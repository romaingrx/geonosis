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
    #[error("a reason has at most {} characters", Reason::MAX_CHARACTERS)]
    TooLong,
    #[error("a reason has no control characters or hidden text")]
    HiddenCharacter,
}

impl Reason {
    /// A prompt would cut a longer one, and its author would not know.
    pub const MAX_CHARACTERS: usize = 10_000;

    /// # Errors
    ///
    /// Returns an error when the text is blank or too long, or a person cannot see all of it.
    pub fn parse(text: &str) -> Result<Self, InvalidReason> {
        if is_blank(text) {
            Err(InvalidReason::Blank)
        } else if text.chars().count() > Self::MAX_CHARACTERS {
            Err(InvalidReason::TooLong)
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
