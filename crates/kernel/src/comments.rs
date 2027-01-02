//! What a person can comment on, and which agents read it.

use alloc::{borrow::ToOwned as _, string::String};

use thiserror::Error;

use crate::{
    characters::{is_blank, is_hidden_in_prose},
    runs::Role,
};

/// The kind of part of an issue or a document that a comment is about.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Part {
    /// Something that the issue has to make true.
    Cover,
    /// One planned change of the map.
    MapChange,
    /// Some words of a text.
    Passage(Source),
}

/// The kind of text that a person quotes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Source {
    /// What a run said.
    Run,
    /// What a run asked a person.
    Question,
    /// The reason or the interface of a goal.
    Goal,
    /// What an issue is about.
    Description,
}

impl Part {
    /// Only who may read the part reads what is said about it. So a comment is no way around
    /// what an agent must not know.
    #[must_use]
    pub const fn is_read_by(self, role: Role) -> bool {
        match (self, role) {
            (
                Self::Cover | Self::Passage(Source::Goal),
                Role::Planner | Role::Checker | Role::Builder | Role::Reviewer,
            )
            | (Self::MapChange, Role::Planner | Role::Builder | Role::Reviewer)
            | (Self::Passage(Source::Run | Source::Question), Role::Planner | Role::Builder) => {
                true
            }
            (Self::Passage(Source::Description), role) => role.reads_description(),
            (Self::MapChange, Role::Checker)
            | (Self::Passage(Source::Run | Source::Question), Role::Checker | Role::Reviewer) => {
                false
            }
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

/// A prompt would cut longer words that a comment is about.
pub const QUOTE_LIMIT: usize = 10_000;

/// For the text on each side of a quote, which only helps to find it.
pub const CONTEXT_LIMIT: usize = 100;

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidQuote {
    #[error("a quote needs some words")]
    Blank,
    #[error("a quote has at most {QUOTE_LIMIT} characters, and {CONTEXT_LIMIT} on each side")]
    TooLong,
}

/// Words that a person selected, with some of the text around them.
#[derive(Clone, Copy, Debug)]
pub struct Quote<'a> {
    pub exact: &'a str,
    pub prefix: &'a str,
    pub suffix: &'a str,
}

impl Quote<'_> {
    /// # Errors
    ///
    /// Returns an error when a person selected nothing, or too much.
    pub fn check(self) -> Result<(), InvalidQuote> {
        let is_longer = |text: &str, limit| text.chars().count() > limit;
        if is_blank(self.exact) {
            Err(InvalidQuote::Blank)
        } else if is_longer(self.exact, QUOTE_LIMIT)
            || is_longer(self.prefix, CONTEXT_LIMIT)
            || is_longer(self.suffix, CONTEXT_LIMIT)
        {
            Err(InvalidQuote::TooLong)
        } else {
            Ok(())
        }
    }
}
