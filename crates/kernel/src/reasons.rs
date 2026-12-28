use alloc::{borrow::ToOwned as _, string::String};

use thiserror::Error;

/// Why a person decided something, in their own words.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reason(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("a decision needs a reason")]
pub struct InvalidReason;

impl Reason {
    /// # Errors
    ///
    /// Returns an error when the text is blank.
    pub fn parse(text: &str) -> Result<Self, InvalidReason> {
        if text.trim().is_empty() {
            Err(InvalidReason)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
