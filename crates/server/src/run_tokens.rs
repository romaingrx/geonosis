//! The tokens with which a run in a pod calls core, and a model through the gateway.

use std::fmt;

use base64ct::{Base64UrlUnpadded, Encoding as _};
use ed25519_dalek::{Signer as _, SigningKey, pkcs8::DecodePrivateKey as _};
use kernel::runs::{Place, Run};
use serde::Serialize;
use serde_json::{Value, json};
use thiserror::Error;
use uuid::Uuid;

use crate::{keys::Key as _, products::Models};

/// Holds the private key. The gateway only gets the public one, so it can make no token.
pub struct Signer(SigningKey);

/// Never says what the key is.
#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("the key of the runs must be an Ed25519 private key in a PEM file")]
pub struct InvalidKey;

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum NoAccess {
    #[error("the run has ended")]
    Ended,
    #[error("only a run in a pod gets tokens")]
    NotInPod,
}

/// The tokens of one run. Both end at its time limit. The gateway also asks core before each
/// call if the run is still open.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunAccess {
    pub core: RunToken,
    /// None for a run without an agent, because it calls no model.
    pub gateway: Option<RunToken>,
}

#[derive(Serialize)]
struct Claims<'a> {
    iss: &'static str,
    aud: &'static str,
    sub: Uuid,
    exp: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    model: Option<&'a str>,
}

#[derive(Clone, PartialEq, Eq)]
pub struct RunToken(String);

impl RunToken {
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for RunToken {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RunToken")
    }
}

impl Signer {
    /// # Errors
    ///
    /// Returns an error when the text is no Ed25519 private key.
    pub fn from_pem(pem: &str) -> Result<Self, InvalidKey> {
        SigningKey::from_pkcs8_pem(pem)
            .map(Self)
            .or(Err(InvalidKey))
    }

    /// The same each time for the same run and models.
    ///
    /// # Errors
    ///
    /// Returns an error when the run must not get any token.
    pub fn access(&self, run: &Run, models: &Models) -> Result<RunAccess, NoAccess> {
        if !run.is_open() {
            return Err(NoAccess::Ended);
        }
        if run.place != Place::Pod {
            return Err(NoAccess::NotInPod);
        }
        let token = |audience, model| {
            self.sign(&json!(Claims {
                iss: "geonosis",
                aud: audience,
                sub: run.id.uuid(),
                exp: run.expires_at.0,
                model,
            }))
        };
        let role = run.job.facts().role;
        Ok(RunAccess {
            core: token("core", None),
            gateway: role.map(|role| token("gateway", Some(models.of(role)))),
        })
    }

    fn sign(&self, claims: &Value) -> RunToken {
        let header = json!({"alg": "EdDSA", "typ": "JWT", "kid": self.public_key()});
        let signed = format!("{}.{}", encoded(&header), encoded(claims));
        let signature = self.0.sign(signed.as_bytes());
        RunToken(format!(
            "{signed}.{}",
            Base64UrlUnpadded::encode_string(&signature.to_bytes())
        ))
    }

    /// The JSON Web Key Set that the gateway checks the tokens with.
    #[must_use]
    pub fn public_keys(&self) -> Value {
        let key = self.public_key();
        json!({"keys": [{
            "kty": "OKP", "crv": "Ed25519", "alg": "EdDSA", "use": "sig", "kid": key, "x": key,
        }]})
    }

    /// It is also its own name, so that two keys can work side by side during a change.
    fn public_key(&self) -> String {
        Base64UrlUnpadded::encode_string(self.0.verifying_key().as_bytes())
    }
}

impl fmt::Debug for Signer {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_tuple("Signer").field(&self.public_key()).finish()
    }
}

fn encoded(part: &Value) -> String {
    Base64UrlUnpadded::encode_string(part.to_string().as_bytes())
}
