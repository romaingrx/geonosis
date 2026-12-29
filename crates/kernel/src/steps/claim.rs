use thiserror::Error;

use crate::{
    gates::{Gap, Main, gaps},
    issues::{Issue, IssueState},
    runs::{Job, Run},
};

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum NotClaimed {
    #[error("this issue is not ready to be built")]
    NotReady,
    #[error("somebody else is building this issue")]
    Taken,
    #[error("the work on this issue is on hold")]
    OnHold,
}

/// The build that a person takes to their own machine.
///
/// # Errors
///
/// Returns an error when there is nothing to build, or somebody builds it.
pub fn claim(issue: &Issue, main: &Main) -> Result<Job, NotClaimed> {
    if issue.is_held() {
        return Err(NotClaimed::OnHold);
    }
    if issue.state != IssueState::Build {
        return Err(NotClaimed::NotReady);
    }
    match gaps(issue, main).into_iter().next() {
        Some(Gap::Missing(job @ Job::Build { .. })) => Ok(job),
        Some(Gap::Open(_)) => Err(NotClaimed::Taken),
        Some(
            Gap::Missing(_)
            | Gap::Blocked(_)
            | Gap::NothingPlanned
            | Gap::Unapproved(_)
            | Gap::Outdated
            | Gap::Failed(_)
            | Gap::Unanswered(_)
            | Gap::Stuck(_)
            | Gap::MapUnchanged(_)
            | Gap::UnknownMain(_)
            | Gap::Busy(_)
            | Gap::TooManyAttempts,
        )
        | None => Err(NotClaimed::NotReady),
    }
}

/// An issue can be dropped until a part of it is on main or on its way there.
#[must_use]
pub fn can_be_dropped(issue: &Issue) -> bool {
    let is_landing = |run: &Run| run.is_open() && !run.job.facts().can_be_stopped;
    issue.state != IssueState::Closed && !issue.has_landed() && !issue.runs.iter().any(is_landing)
}
