use alloc::{borrow::ToOwned as _, string::String};

use thiserror::Error;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum IssueState {
    Plan,
    Build,
    Prove,
    Ship,
    Closed,
}

impl IssueState {
    #[must_use]
    pub const fn next(self) -> Self {
        match self {
            Self::Plan => Self::Build,
            Self::Build => Self::Prove,
            Self::Prove => Self::Ship,
            Self::Ship | Self::Closed => Self::Closed,
        }
    }
}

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
        if text.chars().all(is_blank) {
            Err(InvalidTitle::Blank)
        } else if text.contains(is_hidden) {
            Err(InvalidTitle::HiddenCharacter)
        } else if text.chars().count() > Self::MAX_CHARACTERS {
            Err(InvalidTitle::TooLong)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

const fn is_blank(character: char) -> bool {
    character.is_whitespace() || is_ignorable(character) || character == '\u{2800}'
}

/// Line breaks and characters that a person cannot see, but an agent reads.
/// Emoji, joined letters and right-to-left text need a few of them.
const fn is_hidden(character: char) -> bool {
    let needed = matches!(
        character,
        '\u{61C}' | '\u{200C}'..='\u{200F}' | '\u{FE0E}' | '\u{FE0F}'
    );
    character.is_control()
        || matches!(character, '\u{2028}' | '\u{2029}' | '\u{FFF9}'..='\u{FFFB}')
        || (is_ignorable(character) && !needed)
}

/// The Unicode property `Default_Ignorable_Code_Point`.
const fn is_ignorable(character: char) -> bool {
    matches!(
        character,
        '\u{AD}'
            | '\u{34F}'
            | '\u{61C}'
            | '\u{115F}'..='\u{1160}'
            | '\u{17B4}'..='\u{17B5}'
            | '\u{180B}'..='\u{180F}'
            | '\u{200B}'..='\u{200F}'
            | '\u{202A}'..='\u{202E}'
            | '\u{2060}'..='\u{206F}'
            | '\u{3164}'
            | '\u{FE00}'..='\u{FE0F}'
            | '\u{FEFF}'
            | '\u{FFA0}'
            | '\u{FFF0}'..='\u{FFF8}'
            | '\u{1BCA0}'..='\u{1BCA3}'
            | '\u{1D173}'..='\u{1D17A}'
            | '\u{E0000}'..='\u{E0FFF}'
    )
}
