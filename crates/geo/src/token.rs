use std::{
    io,
    path::{Path, PathBuf},
};

use thiserror::Error;
use tokio::fs;

/// Read again for each use, because it can change.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TokenFile(PathBuf);

pub(crate) struct Token(String);

#[derive(Debug, Error)]
#[error("cannot read the token in {}", path.display())]
pub struct TokenError {
    path: PathBuf,
    source: io::Error,
}

impl TokenFile {
    #[must_use]
    pub const fn new(path: PathBuf) -> Self {
        Self(path)
    }

    pub(crate) fn path(&self) -> &Path {
        &self.0
    }

    pub(crate) async fn read(&self) -> Result<Token, TokenError> {
        match fs::read_to_string(&self.0).await {
            Ok(text) => Ok(Token(text.trim_end().to_owned())),
            Err(source) => Err(TokenError {
                path: self.0.clone(),
                source,
            }),
        }
    }
}

/// A token of Kubernetes is a JWT: two JSON objects and a signature, and `{"` is `eyJ` in base64.
/// The files hold only the newest ones.
const START: &str = "eyJ";

/// Code such as `publicKeyJwk` stays as it is.
pub(crate) fn without_tokens(text: &str) -> String {
    let is_other = |letter: char| !(letter.is_ascii_alphanumeric() || "-_.".contains(letter));
    let mut clean = String::with_capacity(text.len());
    let mut rest = text;
    while let Some((before, after)) = rest.split_once(START) {
        clean.push_str(before);
        let (word, later) = after.split_at(after.find(is_other).unwrap_or(after.len()));
        let mut parts = word.split('.').skip(1);
        let has_claims = parts.next().is_some_and(|part| part.starts_with(START));
        if has_claims && parts.next().is_some() {
            clean.push_str("[token]");
            rest = later;
        } else {
            clean.push_str(START);
            rest = after;
        }
    }
    clean.push_str(rest);
    clean
}

impl Token {
    pub(crate) fn as_str(&self) -> &str {
        &self.0
    }
}
