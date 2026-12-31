use alloc::{borrow::ToOwned as _, string::String};

use thiserror::Error;

use crate::characters::{is_blank, is_hidden_in_prose};

/// Why a person decided something, in their own words.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reason(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidReason {
    #[error("a decision needs a reason")]
    Blank,
    #[error("a reason has no control characters or hidden text")]
    HiddenCharacter,
}

impl Reason {
    /// # Errors
    ///
    /// Returns an error when the text is blank, or a person cannot see all of it.
    pub fn parse(text: &str) -> Result<Self, InvalidReason> {
        if is_blank(text) {
            Err(InvalidReason::Blank)
        } else if text.contains(is_hidden_in_prose) {
            Err(InvalidReason::HiddenCharacter)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
