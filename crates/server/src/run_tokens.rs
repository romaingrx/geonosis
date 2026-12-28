//! The tokens with which a run calls a model through the gateway.

use std::fmt;

use base64ct::{Base64UrlUnpadded, Encoding as _};
use ed25519_dalek::{Signer as _, SigningKey, pkcs8::DecodePrivateKey as _};
use kernel::runs::{Place, Run};
use serde_json::{Value, json};
use thiserror::Error;

use crate::keys::Key as _;

/// Holds the private key. The gateway only gets the public one, so it can make no token.
pub struct Signer(SigningKey);

/// Never says what the key is.
#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("the key of the runs must be an Ed25519 private key in a PEM file")]
pub struct InvalidKey;

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum NoToken {
    #[error("the run has ended")]
    Ended,
    #[error("only a run in a pod uses the gateway")]
    NotInPod,
    #[error("this run has no agent, so it calls no model")]
    NoAgent,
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

    /// A token for this run and this model. It ends at the time limit of the run, and
    /// core refuses its calls as soon as the run has ended.
    ///
    /// # Errors
    ///
    /// Returns an error when the run must not call a model.
    pub fn sign(&self, run: &Run, model: &str) -> Result<String, NoToken> {
        if !run.is_open() {
            return Err(NoToken::Ended);
        }
        if run.place != Place::Pod {
            return Err(NoToken::NotInPod);
        }
        if run.job.facts().role.is_none() {
            return Err(NoToken::NoAgent);
        }
        let header = json!({"alg": "EdDSA", "typ": "JWT", "kid": self.public_key()});
        let claims = json!({
            "iss": "geonosis",
            "aud": "gateway",
            "sub": run.id.uuid(),
            "exp": run.expires_at.0,
            "model": model,
        });
        let signed = format!("{}.{}", encoded(&header), encoded(&claims));
        let signature = self.0.sign(signed.as_bytes());
        Ok(format!(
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
