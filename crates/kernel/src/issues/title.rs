use alloc::{borrow::ToOwned as _, string::String, vec::Vec};

use thiserror::Error;

use crate::characters::{is_blank, is_hidden};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Title(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidTitle {
    #[error("a title needs at least one visible character")]
    Blank,
    #[error("a title is one line without control characters or hidden text")]
    HiddenCharacter,
    #[error("a title has at most {} characters", Title::MAX_CHARACTERS)]
    TooLong,
}

impl Title {
    pub const MAX_CHARACTERS: usize = 200;

    /// Drops the spaces around the text.
    ///
    /// # Errors
    ///
    /// Returns an error when the text is blank, too long or not one plain line.
    pub fn parse(text: &str) -> Result<Self, InvalidTitle> {
        let text = text.trim();
        if is_blank(text) {
            Err(InvalidTitle::Blank)
        } else if text.contains(is_hidden) {
            Err(InvalidTitle::HiddenCharacter)
        } else if text.chars().count() > Self::MAX_CHARACTERS {
            Err(InvalidTitle::TooLong)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    /// Makes one line of a longer text, and cuts what a title has no room for.
    ///
    /// # Errors
    ///
    /// Returns an error when the text is blank or has hidden characters.
    pub fn from_prose(text: &str) -> Result<Self, InvalidTitle> {
        let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if line.chars().count() <= Self::MAX_CHARACTERS {
            return Self::parse(&line);
        }
        let mut cut: String = line.chars().take(Self::MAX_CHARACTERS - 1).collect();
        cut.push('…');
        Self::parse(&cut)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
