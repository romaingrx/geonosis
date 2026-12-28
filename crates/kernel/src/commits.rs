use alloc::{borrow::ToOwned as _, string::String};

use thiserror::Error;

/// The full hash of a git commit. A short one can start to mean two commits.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct CommitHash(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("a commit is 40 or 64 characters from 0 to 9 and a to f")]
pub struct InvalidCommitHash;

impl CommitHash {
    /// # Errors
    ///
    /// Returns an error when the text is not a full hash.
    pub fn parse(text: &str) -> Result<Self, InvalidCommitHash> {
        let hex = |byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f');
        if matches!(text.len(), 40 | 64) && text.bytes().all(hex) {
            Ok(Self(text.to_owned()))
        } else {
            Err(InvalidCommitHash)
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
