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
