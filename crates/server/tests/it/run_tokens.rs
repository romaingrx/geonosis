use std::{
    collections::BTreeMap,
    fs,
    path::Path,
    process::{Command, Output},
};

use base64ct::{Base64UrlUnpadded, Encoding as _};
use ed25519_dalek::{
    Signature, SigningKey, VerifyingKey,
    pkcs8::{EncodePrivateKey as _, spki::der::pem::LineEnding},
};
use kernel::{
    ids::{PersonId, RunId},
    runs::{Job, Moment, Outcome, Place, Run, Status},
};
use serde_json::{Value, json};
use server::run_tokens::{InvalidKey, NoAccess, Signer};

use crate::work::models;

pub(crate) fn pem() -> String {
    let key = SigningKey::from_bytes(&[7; 32]);
    key.to_pkcs8_pem(LineEnding::LF).unwrap().to_string()
}

const fn run() -> Run {
    Run {
        id: RunId::new(1),
        attempt: Some(1),
        job: Job::Build {
            base: BTreeMap::new(),
        },
        place: Place::Pod,
        status: Status::Asked,
        expires_at: Moment(2_000_000_000),
    }
}

fn decoded(part: &str) -> Value {
    serde_json::from_slice(&Base64UrlUnpadded::decode_vec(part).unwrap()).unwrap()
}

#[test]
fn a_token_names_its_run_and_model_and_the_public_key_proves_it() {
    let signer = Signer::from_pem(&pem()).unwrap();
    let token = signer.access(&run(), &models()).unwrap().gateway.unwrap();
    let (content, proof) = token.as_str().rsplit_once('.').unwrap();
    let (header, claims) = content.split_once('.').unwrap();
    assert_eq!(
        decoded(claims),
        json!({
            "iss": "geonosis",
            "aud": "gateway",
            "sub": "00000000-0000-0000-0000-000000000001",
            "exp": 2_000_000_000,
            "model": "claude-builder",
        })
    );

    let public = &signer.public_keys()["keys"][0];
    assert_eq!(decoded(header)["alg"], "EdDSA");
    assert_eq!(decoded(header)["kid"], public["kid"]);
    let x = Base64UrlUnpadded::decode_vec(public["x"].as_str().unwrap()).unwrap();
    let key = VerifyingKey::from_bytes(&x.try_into().unwrap()).unwrap();
    let signature = Signature::from_slice(&Base64UrlUnpadded::decode_vec(proof).unwrap()).unwrap();
    key.verify_strict(content.as_bytes(), &signature).unwrap();
}

#[test]
fn a_run_without_an_agent_only_calls_core() {
    let signer = Signer::from_pem(&pem()).unwrap();
    let check = Run {
        job: Job::LiveCheck,
        ..run()
    };
    let access = signer.access(&check, &models()).unwrap();
    assert_eq!(access.gateway, None);
    let claims = access.core.as_str().split('.').nth(1).unwrap();
    assert_eq!(
        decoded(claims),
        json!({
            "iss": "geonosis",
            "aud": "core",
            "sub": "00000000-0000-0000-0000-000000000001",
            "exp": 2_000_000_000,
        })
    );
}

#[test]
fn a_run_gets_the_same_tokens_each_time_and_nothing_prints_them() {
    let access = || {
        Signer::from_pem(&pem())
            .unwrap()
            .access(&run(), &models())
            .unwrap()
    };
    assert_eq!(access(), access());
    assert!(!format!("{:?}", access()).contains(access().core.as_str()));
}

#[test]
fn a_run_that_does_not_work_in_a_pod_gets_no_token() {
    let signer = Signer::from_pem(&pem()).unwrap();
    let ended = Run {
        status: Status::Ended(Outcome::Stopped),
        ..run()
    };
    let local = Run {
        place: Place::Local(PersonId::new(1)),
        ..run()
    };
    for (run, reason) in [(ended, NoAccess::Ended), (local, NoAccess::NotInPod)] {
        assert_eq!(signer.access(&run, &models()), Err(reason));
    }
}

#[test]
fn nothing_shows_the_private_key() {
    let signer = Signer::from_pem(&pem()).unwrap();
    let public = signer.public_keys();
    assert_eq!(public["keys"][0].get("d"), None);
    assert!(format!("{signer:?}").contains(public["keys"][0]["x"].as_str().unwrap()));
    assert_eq!(Signer::from_pem("any text").unwrap_err(), InvalidKey);
}

fn print_keys(name: &str, content: Option<&str>) -> Output {
    let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
    if let Some(content) = content {
        fs::write(&path, content).unwrap();
    }
    Command::new(env!("CARGO_BIN_EXE_geonosis"))
        .arg("run-keys")
        .env("GEONOSIS_RUN_KEY", &path)
        .output()
        .unwrap()
}

#[test]
fn the_command_prints_the_public_key() {
    let output = print_keys("runs.pem", Some(&pem()));
    assert!(output.status.success());
    let printed: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(printed, Signer::from_pem(&pem()).unwrap().public_keys());
}

#[test]
fn the_command_needs_a_key_and_never_repeats_it() {
    let broken = "not-a-key";
    for (name, content, expected) in [
        ("missing.pem", None, "cannot read the file"),
        ("broken.pem", Some(broken), "must be an Ed25519"),
    ] {
        let output = print_keys(name, content);
        let message = String::from_utf8(output.stderr).unwrap();
        assert!(!output.status.success());
        assert!(message.contains(expected), "{message}");
        assert!(!message.contains(broken));
    }
}
