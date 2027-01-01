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

/// Code such as `publicKeyJwk` stays as it is. Looks at each word once, because a large result
/// can be one word.
pub(crate) fn without_tokens(text: &str) -> String {
    let is_other = |letter: char| !(letter.is_ascii_alphanumeric() || "-_.".contains(letter));
    let mut clean = String::with_capacity(text.len());
    for piece in text.split_inclusive(is_other) {
        let (word, after) = piece.split_at(piece.find(is_other).unwrap_or(piece.len()));
        match before_token(word) {
            Some(before) => clean.extend([before, "[token]"]),
            None => clean.push_str(word),
        }
        clean.push_str(after);
    }
    clean
}

fn before_token(word: &str) -> Option<&str> {
    let mut start = 0_usize;
    let mut parts = word.split('.').peekable();
    while let Some(part) = parts.next() {
        let header = part.find(START);
        let claims = parts.next_if(|next| header.is_some() && next.starts_with(START));
        if let (Some(header), Some(_), Some(_)) = (header, claims, parts.peek()) {
            return word.get(..start.saturating_add(header));
        }
        start = start.saturating_add(part.len()).saturating_add(1);
    }
    None
}

impl Token {
    pub(crate) fn as_str(&self) -> &str {
        &self.0
    }
}
