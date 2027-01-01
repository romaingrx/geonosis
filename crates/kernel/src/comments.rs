//! What a person can comment on, and which agents read it.

use alloc::{borrow::ToOwned as _, string::String};

use thiserror::Error;

use crate::{
    characters::{is_blank, is_hidden_in_prose},
    runs::Role,
};

/// The kind of part of an issue that a comment is about.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Part {
    /// Something that the issue has to make true.
    Cover,
    /// One planned change of the map.
    MapChange,
}

impl Part {
    /// Only who may read the part reads what is said about it. So a comment is no way around
    /// what an agent must not know.
    #[must_use]
    pub const fn is_read_by(self, role: Role) -> bool {
        match (self, role) {
            (Self::Cover, Role::Planner | Role::Checker | Role::Builder | Role::Reviewer)
            | (Self::MapChange, Role::Planner | Role::Builder | Role::Reviewer) => true,
            (Self::MapChange, Role::Checker) => false,
        }
    }
}

/// What a person says about a part.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Remark(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidRemark {
    #[error("a comment needs some words")]
    Blank,
    #[error("a comment has at most {} characters", Remark::MAX_CHARACTERS)]
    TooLong,
    #[error("a comment has no control characters or hidden text")]
    HiddenCharacter,
}

impl Remark {
    /// A prompt would cut a longer one, and its author would not know.
    pub const MAX_CHARACTERS: usize = 10_000;

    /// # Errors
    ///
    /// Returns an error when the text is blank or too long, or a person cannot see all of it.
    pub fn parse(text: &str) -> Result<Self, InvalidRemark> {
        if is_blank(text) {
            Err(InvalidRemark::Blank)
        } else if text.chars().count() > Self::MAX_CHARACTERS {
            Err(InvalidRemark::TooLong)
        } else if text.contains(is_hidden_in_prose) {
            Err(InvalidRemark::HiddenCharacter)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
