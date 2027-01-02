//! What a person writes to an agent while it works.

use alloc::{borrow::ToOwned as _, string::String};

use thiserror::Error;

use crate::characters::{is_blank, is_hidden_in_prose};

/// The words of a message. They steer the agent and approve nothing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Words(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidWords {
    #[error("a message needs some words")]
    Blank,
    #[error("a message has at most {} characters", Words::MAX_CHARACTERS)]
    TooLong,
    #[error("a message has no control characters or hidden text")]
    HiddenCharacter,
}

impl Words {
    pub const MAX_CHARACTERS: usize = 4_000;

    /// # Errors
    ///
    /// Returns an error when the text is blank or too long, or a person cannot see all of it.
    pub fn parse(text: &str) -> Result<Self, InvalidWords> {
        if is_blank(text) {
            Err(InvalidWords::Blank)
        } else if text.chars().count() > Self::MAX_CHARACTERS {
            Err(InvalidWords::TooLong)
        } else if text.contains(is_hidden_in_prose) {
            Err(InvalidWords::HiddenCharacter)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
