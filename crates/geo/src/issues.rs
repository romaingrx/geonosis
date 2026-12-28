use std::io::{self, Read, Write};

use api::issues::{Issue, IssueState};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ShowError {
    #[error("this is not an issue: {0}")]
    Parse(#[from] serde_json::Error),
    #[error("cannot write the issue: {0}")]
    Write(#[from] io::Error),
}

/// # Errors
///
/// Returns an error when the input is not an issue or the output is closed.
pub fn show(input: impl Read, mut output: impl Write) -> Result<(), ShowError> {
    let issue: Issue = serde_json::from_reader(input)?;
    let state = match issue.state {
        IssueState::Plan => "plan",
        IssueState::Build => "build",
        IssueState::Prove => "prove",
        IssueState::Ship => "ship",
        IssueState::Closed => "closed",
    };
    writeln!(output, "{} [{state}] {}", issue.number, issue.title)?;
    Ok(())
}
