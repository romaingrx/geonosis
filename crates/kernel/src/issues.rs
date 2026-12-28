use alloc::{collections::BTreeSet, vec::Vec};

use crate::{
    approvals::{Answered, Owners, Version},
    commits::CommitHash,
    criteria::Covered,
    ids::{IssueId, PersonId, RunId},
    repos::{Change, Repo},
    runs::{Intent, Job, Purpose, Run},
};

mod title;

pub use self::title::{InvalidTitle, Title};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum IssueState {
    Plan,
    Build,
    Prove,
    Ship,
    Closed,
}

/// Everything that is saved about one issue.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Issue {
    pub state: IssueState,
    /// Rises each time the issue goes back.
    pub attempt: u32,
    /// Builds that failed since a person last looked at them.
    pub failures: u32,
    /// Times that it went back since a person last looked at it.
    pub returns: u32,
    pub owner: PersonId,
    pub covers: BTreeSet<Covered>,
    /// The repos it may change, in the order in which they land.
    pub repos: Vec<Repo>,
    /// The issues it waits for that are still open.
    pub blocked_by: BTreeSet<IssueId>,
    /// None for work that restores a promise, which was approved with the map.
    pub goal: Option<Goal>,
    pub map: MapApproval,
    pub merge_answers: Vec<Answered>,
    pub builder: Builder,
    /// Whether the product runs somewhere after a merge.
    pub deployed: bool,
    /// The product is paused.
    pub paused: bool,
    /// A question about this issue waits for a person.
    pub undecided: bool,
    /// Runs that a person has looked at and wants to try again.
    pub retried: BTreeSet<RunId>,
    /// From old to new.
    pub runs: Vec<Run>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Goal {
    pub version: Version,
    /// What the hidden checks are written from. Names only this part of the goal, so that
    /// a new criterion for another issue does not make these checks outdated.
    pub interface: Version,
    pub owners: Owners,
    /// From old to new.
    pub answers: Vec<Answered>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct MapApproval {
    /// None when the shape should stay the same.
    pub planned: Option<Version>,
    /// The owners of every part that the plan or the build touches.
    pub owners: Owners,
    /// From old to new.
    pub answers: Vec<Answered>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Builder {
    /// Core starts a builder.
    Factory,
    /// The issue waits until somebody claims it.
    Claim,
}

impl IssueState {
    /// None after the last state.
    #[must_use]
    pub const fn next(self) -> Option<Self> {
        match self {
            Self::Plan => Some(Self::Build),
            Self::Build => Some(Self::Prove),
            Self::Prove => Some(Self::Ship),
            Self::Ship => Some(Self::Closed),
            Self::Closed => None,
        }
    }
}

/// What its past runs say. Which gate is open is not decided here.
impl Issue {
    /// New work and merges wait while a person has to look.
    #[must_use]
    pub const fn is_held(&self) -> bool {
        self.paused || self.undecided
    }

    #[must_use]
    pub fn run(&self, id: RunId) -> Option<&Run> {
        self.runs.iter().find(|run| run.id == id)
    }

    pub(crate) fn attempt_runs(&self) -> impl DoubleEndedIterator<Item = &Run> {
        self.runs
            .iter()
            .filter(|run| run.attempt == Some(self.attempt))
    }

    /// The commits of the newest build that passed, before they are combined with main.
    #[must_use]
    pub fn built(&self) -> Option<Change> {
        let is_build = |run: &&Run| matches!(run.job, Job::Build { .. });
        self.attempt_runs().rev().find(is_build)?.change()
    }

    /// The hidden checks in force. They outlive an attempt that only failed to build.
    #[must_use]
    pub fn hidden_checks(&self) -> Option<&CommitHash> {
        self.last_checks()?.checks()
    }

    pub(crate) fn last_checks(&self) -> Option<&Run> {
        self.runs.iter().rev().find(|run| run.checks().is_some())
    }

    /// Whether the change, or a part of it, is on main in this attempt.
    #[must_use]
    pub fn has_landed(&self) -> bool {
        self.repos.iter().any(|repo| {
            self.is_landed(Purpose::Change, repo) && !self.is_landed(Purpose::Revert, repo)
        })
    }

    pub(crate) fn is_landed(&self, purpose: Purpose, repo: &Repo) -> bool {
        self.attempt_runs().any(|run| {
            run.output().is_some()
                && matches!(&run.job, Job::Land(landing) if landing.purpose == purpose && landing.repo == *repo)
        })
    }

    /// Why the change comes out. It stays the same when main moves in between.
    pub(crate) fn reverted_because(&self) -> Option<RunId> {
        self.attempt_runs().find_map(|run| match &run.job {
            Job::Combine {
                intent: Intent::Revert { because },
                ..
            } => Some(*because),
            Job::Combine {
                intent: Intent::Change | Intent::Publish,
                ..
            }
            | Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::TryAccess
            | Job::Build { .. }
            | Job::Check { .. }
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::Land(_)
            | Job::LiveCheck => None,
        })
    }

    /// Until a part is on main, a no stops the change. After a revert there is nothing left
    /// to approve.
    pub(crate) fn can_still_be_refused(&self) -> bool {
        !self.has_landed() && self.reverted_because().is_none()
    }
}
