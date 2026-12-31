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

/// Each token of Kubernetes starts like this. The files hold only the newest ones.
const START: &str = "eyJ";

pub(crate) fn without_tokens(text: &str) -> String {
    let is_token = |letter: char| letter.is_ascii_alphanumeric() || "-_.".contains(letter);
    let mut parts: Vec<_> = text.split(START).collect();
    for part in parts.iter_mut().skip(1) {
        *part = part.trim_start_matches(is_token);
    }
    parts.join("[token]")
}

impl Token {
    pub(crate) fn as_str(&self) -> &str {
        &self.0
    }
}
