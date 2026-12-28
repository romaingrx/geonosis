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
    pub fn after(self, gate: GateResult) -> Result<Self, IssueClosed> {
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
    #[error("a title is one line without control characters")]
    ControlCharacter,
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
        if text.is_empty() {
            Err(InvalidTitle::Blank)
        } else if text.contains(char::is_control) {
            Err(InvalidTitle::ControlCharacter)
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
