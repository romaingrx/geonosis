use thiserror::Error;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IssueState {
    Plan,
    Build,
    Prove,
    Ship,
    Closed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GateResult {
    Passed,
    Failed,
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("a closed issue cannot move")]
pub struct IssueClosed;

impl IssueState {
    /// # Errors
    ///
    /// Returns [`IssueClosed`] when the issue is already closed.
    pub const fn after(self, gate: GateResult) -> Result<Self, IssueClosed> {
        match (self, gate) {
            (Self::Plan, GateResult::Failed) => Ok(Self::Plan),
            (Self::Plan, GateResult::Passed)
            | (Self::Build | Self::Prove | Self::Ship, GateResult::Failed) => Ok(Self::Build),
            (Self::Build, GateResult::Passed) => Ok(Self::Prove),
            (Self::Prove, GateResult::Passed) => Ok(Self::Ship),
            (Self::Ship, GateResult::Passed) => Ok(Self::Closed),
            (Self::Closed, GateResult::Passed | GateResult::Failed) => Err(IssueClosed),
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
    character.is_whitespace()
        || matches!(character, '\u{200B}'..='\u{200F}' | '\u{2060}' | '\u{FEFF}')
}

/// Line breaks, characters that reorder the text around them, and the tag
/// characters, which an agent reads but a person cannot see.
const fn is_hidden(character: char) -> bool {
    character.is_control()
        || matches!(
            character,
            '\u{2028}'..='\u{202E}' | '\u{2066}'..='\u{2069}' | '\u{E0000}'..='\u{E007F}'
        )
}
