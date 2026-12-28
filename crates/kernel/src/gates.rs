use alloc::{collections::BTreeSet, vec::Vec};

use crate::{
    ids::{IssueId, RunId},
    issues::{Issue, IssueState},
    repos::{Commits, Repo},
    runs::Job,
};

mod approval;
mod build;
mod evidence;
mod landing;
mod plan;
mod prove;
mod ship;

pub(crate) use self::{approval::is_refused, evidence::done};
pub use self::{
    approval::{Approval, Unapproved},
    evidence::BROKEN_LIMIT,
};

/// The branches that everything lands on, as the code host shows them now.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Main {
    pub commits: Commits,
    /// Repos where another issue is landing.
    pub busy: BTreeSet<Repo>,
}

/// One thing that keeps a gate closed.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Gap {
    Blocked(BTreeSet<IssueId>),
    /// The plan names no criterion or no repo.
    NothingPlanned,
    Unapproved(Unapproved),
    /// What the issue covers changed after its checks were written.
    Outdated,
    /// This job has not been done yet.
    Missing(Job),
    Open(RunId),
    Failed(RunId),
    /// Three runs of the same job in a row broke.
    Stuck(RunId),
    /// The build does not make the map change that was planned.
    MapUnchanged(RunId),
    /// The code host did not tell where main is.
    UnknownMain(Repo),
    Busy(Repo),
    /// The issue went back too often to try again without a person.
    TooManyAttempts,
}

/// Everything that keeps the issue in its state. The gate is open when this is empty.
#[must_use]
pub fn gaps(issue: &Issue, main: &Main) -> Vec<Gap> {
    match (issue.state, plan::overtaken(issue)) {
        (IssueState::Closed, _) => Vec::new(),
        (IssueState::Plan, _) => plan::gaps(issue),
        (_, Some(gap)) => [gap].into(),
        (IssueState::Build, None) => build::built(issue, main).err().into_iter().collect(),
        (IssueState::Prove, None) => prove::gaps(issue, main),
        (IssueState::Ship, None) => ship::shipped(issue, main).err().into_iter().collect(),
    }
}
