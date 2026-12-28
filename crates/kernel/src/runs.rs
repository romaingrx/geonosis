use alloc::collections::BTreeSet;

use thiserror::Error;

use crate::{
    actors::Caller,
    approvals::Version,
    commits::CommitHash,
    criteria::Covered,
    ids::{PersonId, RunId},
    repos::{Change, Commits, Repo},
};

/// Seconds since 1970. The caller reads the clock.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Moment(pub u64);

/// One attempt at one step, done by a pod, a person's own machine or core.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Run {
    pub id: RunId,
    /// The attempt of the issue that this run belongs to. None for a check of the running
    /// product that no issue asked for.
    pub attempt: Option<u32>,
    pub job: Job,
    pub place: Place,
    pub status: Status,
    /// Every run has a time limit. A person's own machine moves it with each `geo` command.
    pub expires_at: Moment,
}

/// What a run does, with everything that decides if its result still counts.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Job {
    /// Details the issue.
    Plan,
    /// Writes the hidden checks.
    WriteChecks {
        covers: BTreeSet<Covered>,
        /// The interface of the goal. None for work that restores a promise.
        interface: Option<Version>,
    },
    /// Runs the hidden checks on main, where the feature is missing.
    TryChecks {
        checks: CommitHash,
    },
    /// Uses every access that the builder will need.
    TryAccess,
    Build {
        base: Commits,
    },
    /// Runs the hidden checks on a change, and reads its map.
    Check {
        change: Change,
        checks: CommitHash,
    },
    /// Decides who was wrong when a check failed. It passes when the check was right.
    Judge {
        check: RunId,
    },
    Review {
        change: Change,
    },
    /// Makes the commits to land on top of the newest main.
    Combine {
        intent: Intent,
        base: Commits,
    },
    /// Moves main of one repo.
    Land(Landing),
    /// Checks the product while it runs.
    LiveCheck,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Landing {
    pub purpose: Purpose,
    pub repo: Repo,
    /// Main moves only from this commit.
    pub base: CommitHash,
    pub head: CommitHash,
    /// The run that allows it: the check of these commits, or for a revert the live
    /// check that failed.
    pub proof: RunId,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Purpose {
    /// The change itself.
    Change,
    /// Takes the change out again.
    Revert,
    /// Makes the hidden checks visible, once the change is known to work.
    Publish,
}

/// A purpose, with the run that is the reason for a revert.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Intent {
    Change,
    Revert {
        /// The run that failed.
        because: RunId,
    },
    Publish,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Role {
    Planner,
    Checker,
    Builder,
    Reviewer,
}

/// What is the same for every run of one kind of job.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Facts {
    /// The role whose access the run gets. Core and plain checks use no agent.
    pub role: Option<Role>,
    pub pods: &'static [Pod],
    /// Whether what the run hands in can tell something about the hidden checks. Until
    /// the issue is closed, builders and reviewers never see its text.
    pub is_secret: bool,
    /// False when the run can still change main after nobody waits for it any more.
    pub can_be_stopped: bool,
}

/// The pods of a run. Two pods share no files, no processes and no network address.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Pod {
    /// An agent at work, without the hidden checks.
    Work,
    /// The product, which answers what it is asked. It holds no token.
    Product,
    /// The hidden checks. It reads the change as data, to compare the maps, and never
    /// loads its code or settings.
    Checks,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Place {
    Pod,
    /// The machine of the person who claimed the issue.
    Local(PersonId),
    Core,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Status {
    /// Saved, before anything happens outside.
    Asked,
    Started,
    Ended(Outcome),
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Outcome {
    Passed(Output),
    Failed,
    /// The change is not at fault, the hidden checks are.
    WrongCheck,
    /// Nothing was learned about the change.
    Broken(Cause),
    /// The work is not wanted any more.
    Stopped,
}

/// What a run that passed leaves behind.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Output {
    Nothing,
    /// The commit that holds the hidden checks.
    Checks(CommitHash),
    Built(Commits),
    /// The map difference that was found in the code, if there is one.
    Map(Option<Version>),
    Landed(CommitHash),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Cause {
    /// The pod or the machine went away.
    Lost,
    TimedOut,
    /// The model or the code host refused to do it.
    Refused,
    /// It handed in something that this kind of run cannot find.
    Unusable,
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum NotAccepted {
    #[error("this run has ended, so it can hand in nothing")]
    Ended,
    #[error("this is not a result of this kind of run")]
    WrongResult,
    #[error("this run belongs to somebody else")]
    NotYours,
}

impl Intent {
    #[must_use]
    pub const fn purpose(self) -> Purpose {
        match self {
            Self::Change => Purpose::Change,
            Self::Revert { .. } => Purpose::Revert,
            Self::Publish => Purpose::Publish,
        }
    }
}

impl Job {
    /// Every fact about a kind of job is here, so a new job has to state all of them.
    #[must_use]
    pub fn facts(&self) -> Facts {
        let (role, pods, can_be_stopped): (_, &[Pod], _) = match self {
            Self::Plan => (Some(Role::Planner), &[Pod::Work], true),
            Self::WriteChecks { .. } | Self::Judge { .. } => {
                (Some(Role::Checker), &[Pod::Checks], true)
            }
            Self::TryAccess | Self::Build { .. } => (Some(Role::Builder), &[Pod::Work], true),
            Self::Review { .. } => (Some(Role::Reviewer), &[Pod::Work], true),
            Self::TryChecks { .. } | Self::Check { .. } => {
                (None, &[Pod::Product, Pod::Checks], true)
            }
            Self::LiveCheck => (None, &[Pod::Checks], true),
            Self::Combine { .. } => (None, &[], true),
            Self::Land(_) => (None, &[], false),
        };
        Facts {
            role,
            pods,
            is_secret: pods.contains(&Pod::Checks),
            can_be_stopped,
        }
    }

    /// Where core runs it. Only a person can take a build to their own machine.
    #[must_use]
    pub fn place(&self) -> Place {
        if self.facts().pods.is_empty() {
            Place::Core
        } else {
            Place::Pod
        }
    }

    /// Work that takes a broken change out goes on while everything else is paused.
    #[must_use]
    pub const fn runs_while_held(&self) -> bool {
        match self {
            Self::LiveCheck => true,
            Self::Combine { intent, .. } => matches!(intent.purpose(), Purpose::Revert),
            Self::Land(landing) => matches!(landing.purpose, Purpose::Revert),
            Self::Plan
            | Self::WriteChecks { .. }
            | Self::TryChecks { .. }
            | Self::TryAccess
            | Self::Build { .. }
            | Self::Check { .. }
            | Self::Judge { .. }
            | Self::Review { .. } => false,
        }
    }

    fn can_end_with(&self, outcome: &Outcome) -> bool {
        match outcome {
            Outcome::Broken(_) => true,
            // Only core stops work that is not wanted any more, and it asks nobody.
            Outcome::Stopped => false,
            // A judge says who was wrong, and the code host lands a change or refuses it.
            Outcome::Failed => !matches!(self, Self::Judge { .. } | Self::Land(_)),
            Outcome::WrongCheck => matches!(self, Self::Check { .. } | Self::Judge { .. }),
            Outcome::Passed(output) => self.can_leave(output),
        }
    }

    fn can_leave(&self, output: &Output) -> bool {
        match self {
            Self::Plan
            | Self::TryChecks { .. }
            | Self::TryAccess
            | Self::Judge { .. }
            | Self::Review { .. }
            | Self::LiveCheck => *output == Output::Nothing,
            Self::WriteChecks { .. } => matches!(output, Output::Checks(_)),
            Self::Build { base } | Self::Combine { base, .. } => {
                matches!(output, Output::Built(head) if head.keys().eq(base.keys()))
            }
            Self::Check { .. } => matches!(output, Output::Map(_)),
            Self::Land(_) => matches!(output, Output::Landed(_)),
        }
    }
}

impl Run {
    #[must_use]
    pub const fn is_open(&self) -> bool {
        matches!(self.status, Status::Asked | Status::Started)
    }

    /// Whether this caller may hand in this result now. A worker that lost its claim
    /// has an ended run, so it can write nothing.
    ///
    /// # Errors
    ///
    /// Returns an error when the run is over or belongs to somebody else, or could not
    /// have found this.
    pub fn hand_in(
        &self,
        caller: Caller,
        now: Moment,
        outcome: &Outcome,
    ) -> Result<(), NotAccepted> {
        let is_theirs = match (self.place, caller) {
            (Place::Pod, Caller::Run(run)) => run == self.id,
            (Place::Local(owner), Caller::Geo(person)) => {
                person == owner && matches!(self.job, Job::Build { .. })
            }
            (Place::Pod | Place::Local(_) | Place::Core, _) => false,
        };
        if !is_theirs {
            Err(NotAccepted::NotYours)
        } else if self.expires_at <= now {
            Err(NotAccepted::Ended)
        } else {
            self.accept(outcome)
        }
    }

    /// Whether the run can end like this, for what core itself saw.
    ///
    /// # Errors
    ///
    /// Returns an error when the run has ended, or could not have found this.
    pub fn accept(&self, outcome: &Outcome) -> Result<(), NotAccepted> {
        if !self.is_open() {
            Err(NotAccepted::Ended)
        } else if !self.job.can_end_with(outcome) {
            Err(NotAccepted::WrongResult)
        } else {
            Ok(())
        }
    }
}
