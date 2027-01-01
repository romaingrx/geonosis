use alloc::{
    collections::{BTreeMap, BTreeSet},
    vec::Vec,
};

use crate::{
    approvals::{Answered, Owners, Version},
    commits::CommitHash,
    criteria::Covered,
    ids::{IssueId, PersonId, RunId},
    repos::{Change, Combination, Repo},
    runs::{
        Intent, Job, Outcome, Output, Place, Purpose, Run, Status, built, of_attempt,
        reverted_because,
    },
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
    pub owner_access: OwnerAccess,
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
    /// Who was wrong when hidden checks failed, as the owner decided for each run.
    pub faults: BTreeMap<RunId, Fault>,
    /// From old to new.
    pub runs: Vec<Run>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Fault {
    Change,
    Checks,
}

/// Whether the owner still sees the product. Core accepts nothing that is done for an owner
/// who does not.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum OwnerAccess {
    Kept,
    Lost {
        /// Who gets the issue. None when nobody can take it, and then it waits.
        successor: Option<PersonId>,
    },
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

    /// Whether everybody may read what a run of this job said. Until the issue is closed,
    /// it could tell a builder about the hidden checks.
    #[must_use]
    pub fn shows_words_of(self, job: &Job) -> bool {
        self.shows_hidden_checks() || !job.facts().is_secret
    }

    /// Whether everybody may read about the hidden checks.
    #[must_use]
    pub fn shows_hidden_checks(self) -> bool {
        self == Self::Closed
    }
}

impl Issue {
    /// Whether what happens there still counts. Core works in nobody's name, so it goes on
    /// for an owner without access.
    pub(crate) fn accepts_work_in(&self, place: Place) -> bool {
        match (self.owner_access, place) {
            (OwnerAccess::Kept, _) | (OwnerAccess::Lost { .. }, Place::Core) => true,
            (OwnerAccess::Lost { .. }, Place::Local(person)) => person != self.owner,
            (OwnerAccess::Lost { .. }, Place::Pod) => false,
        }
    }

    /// New work and merges wait while a person has to look.
    #[must_use]
    pub const fn is_held(&self) -> bool {
        self.paused || self.undecided || matches!(self.owner_access, OwnerAccess::Lost { .. })
    }

    #[must_use]
    pub fn run(&self, id: RunId) -> Option<&Run> {
        self.runs.iter().find(|run| run.id == id)
    }

    pub(crate) fn attempt_runs(&self) -> impl DoubleEndedIterator<Item = &Run> {
        of_attempt(&self.runs, self.attempt)
    }

    /// The commits of the newest build, if it passed, before they are combined with main.
    #[must_use]
    pub fn built(&self) -> Option<Change> {
        built(&self.runs, self.attempt)
    }

    /// What a run has to combine for this intent. A repo where that landed already is left
    /// out. None when there is nothing yet.
    #[must_use]
    pub fn combination(&self, intent: Intent) -> Option<Combination> {
        match intent {
            Intent::Change => {
                let mut change = self.built()?;
                let is_open = |repo: &Repo| !self.is_landed(Purpose::Change, repo);
                change.base.retain(|repo, _| is_open(repo));
                change.head.retain(|repo, _| is_open(repo));
                Some(Combination::Add(change))
            }
            Intent::Revert { .. } => Some(Combination::TakeOut(self.landed())),
        }
    }

    /// Where main was before each part of the change that is on it now, and after it.
    fn landed(&self) -> Change {
        let mut landed = Change::default();
        for run in self.attempt_runs() {
            if let (Job::Land(landing), Some(Output::Landed(commit))) = (&run.job, run.output())
                && landing.purpose == Purpose::Change
                && !self.is_landed(Purpose::Revert, &landing.repo)
            {
                landed
                    .base
                    .insert(landing.repo.clone(), landing.base.clone());
                landed.head.insert(landing.repo.clone(), commit.clone());
            }
        }
        landed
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

    /// The newest failed check of this attempt that still needs an answer or has one. Its gap
    /// is gone when main moves before the answer, and the answer still counts.
    pub(crate) fn failed_check(&self) -> Option<RunId> {
        let mut runs = self.attempt_runs().rev();
        let check = runs.find(|run| {
            matches!(run.job, Job::Check { .. })
                && run.status == Status::Ended(Outcome::Failed)
                && !self.retried.contains(&run.id)
        })?;
        (!self.has_landed()).then_some(check.id)
    }

    pub(crate) fn is_landed(&self, purpose: Purpose, repo: &Repo) -> bool {
        self.attempt_runs().any(|run| {
            run.output().is_some()
                && matches!(&run.job, Job::Land(landing) if landing.purpose == purpose && landing.repo == *repo)
        })
    }

    /// The landing of the change that failed in this attempt. Its gap is gone when main moves.
    pub(crate) fn failed_landing(&self) -> Option<RunId> {
        let mut runs = self.attempt_runs();
        let has_failed = |run: &&Run| {
            run.status == Status::Ended(Outcome::Failed)
                && matches!(&run.job, Job::Land(landing) if landing.purpose == Purpose::Change)
        };
        runs.find(has_failed).map(|run| run.id)
    }

    /// Why the change comes out. It stays the same when main moves in between.
    pub(crate) fn reverted_because(&self) -> Option<RunId> {
        reverted_because(self.attempt_runs())
    }
}
