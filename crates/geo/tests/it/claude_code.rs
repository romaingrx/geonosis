//! The driver, with a script in the place of Claude Code. Its lines are recorded from version
//! 2.1.358, without the fields that nobody reads. The real one runs in the tests of the gateway.

use std::{fs, os::unix::fs::PermissionsExt as _, path::PathBuf, process::Command, time::Duration};

use geo::{
    harness::{
        ClaudeCode, Ending, Finished, Gateway, Harness as _, HarnessError, Instructions, Model,
        ModelAccess, Task,
    },
    token::TokenFile,
};
use tokio::{
    select,
    time::{sleep, timeout},
};

const START: &str = r#"{"type":"system","subtype":"init","model":"claude-asked"}"#;
const MESSAGE: &str = r#"{"type":"assistant","message":{"model":"claude-answered","content":[]}}"#;
const OWN_MESSAGE: &str = r#"{"type":"assistant","message":{"model":"<synthetic>","content":[]}}"#;
const DONE: &str = r#"{"type":"result","subtype":"success","is_error":false,"stop_reason":"end_turn","total_cost_usd":0.00036799999999999995,"result":"All done"}"#;
const REFUSED: &str = r#"{"type":"result","subtype":"success","is_error":true,"stop_reason":"refusal","total_cost_usd":0.5,"result":"API Error: flagged"}"#;
const NOT_SIGNED_IN: &str = r#"{"type":"result","subtype":"success","is_error":true,"stop_reason":"stop_sequence","total_cost_usd":0,"result":"API Error: 401 no"}"#;

struct Pod {
    folder: PathBuf,
    task: Task,
}

impl Pod {
    fn new(name: &str) -> Self {
        let folder = PathBuf::from(env!("CARGO_TARGET_TMPDIR"))
            .join("claude_code")
            .join(name);
        if folder.exists() {
            fs::remove_dir_all(&folder).unwrap();
        }
        fs::create_dir_all(&folder).unwrap();
        let token = folder.join("token");
        fs::write(&token, "secret-token").unwrap();
        let task = Task {
            prompt: "Fold constants".to_owned(),
            folder: folder.clone(),
            instructions: Instructions::OfTheRepo,
            model: Model {
                name: "claude-asked".to_owned(),
                effort: Some("high".to_owned()),
                access: ModelAccess::Gateway(Gateway {
                    url: "http://gateway".to_owned(),
                    token: TokenFile::new(token),
                }),
            },
        };
        Self { folder, task }
    }

    async fn work(&self, lines: &[&str]) -> Result<Finished, HarnessError> {
        let lines = lines.join("\n");
        self.run(&format!(
            "echo \"$@\" > arguments; env > environment; cat > prompt\ncat <<'END'\n{lines}\nEND"
        ))
        .await
    }

    async fn run(&self, script: &str) -> Result<Finished, HarnessError> {
        let program = self.folder.join("claude");
        let script = format!("#!/bin/sh\n{script}\n");
        fs::write(&program, script).unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        ClaudeCode::new(program).work(&self.task).await
    }

    fn read(&self, name: &str) -> String {
        fs::read_to_string(self.folder.join(name)).unwrap()
    }
}

#[tokio::test]
async fn reports_the_model_that_answered_and_the_cost() {
    let pod = Pod::new("done");
    let finished = pod
        .work(&[START, MESSAGE, OWN_MESSAGE, DONE])
        .await
        .unwrap();
    let expected = Finished {
        ending: Ending::Answered("All done".to_owned()),
        model: Some("claude-answered".to_owned()),
        cost_micro_usd: Some(368),
    };
    assert_eq!(finished, expected);
    assert_eq!(pod.read("prompt"), "Fold constants");
    assert!(pod.read("arguments").contains("--effort high"));
}

#[tokio::test]
async fn the_agent_gets_the_place_of_the_token_and_never_the_token() {
    let pod = Pod::new("token");
    pod.work(&[MESSAGE, DONE]).await.unwrap();
    for place in ["arguments", "environment"] {
        assert!(!pod.read(place).contains("secret-token"), "{place}");
    }
    let place = format!(
        "GEONOSIS_GATEWAY_TOKEN_FILE={}",
        pod.folder.join("token").display()
    );
    assert!(pod.read("environment").contains(&place));
}

#[tokio::test]
async fn a_refusal_is_no_error_and_has_a_cost() {
    let finished = Pod::new("refused")
        .work(&[MESSAGE, OWN_MESSAGE, REFUSED])
        .await
        .unwrap();
    assert_eq!(finished.ending, Ending::Refused);
    assert_eq!(finished.cost_micro_usd, Some(500_000));
}

#[tokio::test]
async fn an_end_without_a_result_is_an_error() {
    let cause = |ended: Result<Finished, HarnessError>| ended.unwrap_err().to_string();
    let broken = Pod::new("broken").work(&[START, NOT_SIGNED_IN]).await;
    assert!(cause(broken).contains("401 no"));
    let cut_off = Pod::new("cut_off").work(&[START, MESSAGE]).await;
    assert!(cause(cut_off).contains("without a result"));
}

#[tokio::test]
async fn an_end_before_the_whole_prompt_is_read_keeps_its_reason() {
    let mut pod = Pod::new("early");
    pod.task.prompt = "Fold constants ".repeat(100_000);
    let ended = pod.run(&format!("cat <<'END'\n{NOT_SIGNED_IN}\nEND")).await;
    assert!(ended.unwrap_err().to_string().contains("401 no"));
}

#[tokio::test]
async fn the_agent_ends_when_nobody_waits_for_it() {
    let pod = Pod::new("dropped");
    let wait_until = async |script: &str| {
        while !Command::new("sh")
            .args(["-c", script])
            .current_dir(&pod.folder)
            .status()
            .unwrap()
            .success()
        {
            sleep(Duration::from_millis(20)).await;
        }
    };
    select! {
        ended = pod.run("echo $$ > new; mv new pid; exec sleep 60") => panic!("{ended:?}"),
        () = wait_until("test -e pid") => {}
    }
    timeout(Duration::from_secs(5), wait_until("! kill -0 $(cat pid)"))
        .await
        .unwrap();
}

#[tokio::test]
async fn says_what_it_cannot_do_yet() {
    let mut pod = Pod::new("cannot");
    pod.task.model.access = ModelAccess::OwnSignIn;
    let signed_in = pod.work(&[DONE]).await;
    assert!(matches!(signed_in, Err(HarnessError::Unsupported(_))));

    let mut judge = Pod::new("judge");
    judge.task.instructions = Instructions::Only("Judge it".to_owned());
    let judged = judge.work(&[DONE]).await;
    assert!(matches!(judged, Err(HarnessError::Unsupported(_))));
}
