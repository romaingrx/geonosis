use alloc::collections::BTreeSet;
use core::time::Duration;

use crate::{
    approvals::Version,
    commits::CommitHash,
    criteria::Covered,
    ids::RunId,
    repos::{Change, Commits, Repo},
    runs::{Outcome, Output, Place},
};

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
        /// Where main was when the work began.
        base: Commits,
        /// Where the builder starts: the base, or what a build that asked a person left.
        start: Commits,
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
    /// The run that allows it: the check of these commits, or for a revert the run that
    /// failed.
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
    /// How long core waits for it. A person who claims a build gets another limit.
    pub time_limit: Duration,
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
        let (role, pods, can_be_stopped, minutes): (_, &[Pod], _, _) = match self {
            Self::Plan => (Some(Role::Planner), &[Pod::Work], true, 60),
            Self::WriteChecks { .. } => (Some(Role::Checker), &[Pod::Checks], true, 120),
            Self::Judge { .. } => (Some(Role::Checker), &[Pod::Checks], true, 30),
            Self::TryAccess => (Some(Role::Builder), &[Pod::Work], true, 15),
            Self::Build { .. } => (Some(Role::Builder), &[Pod::Work], true, 240),
            Self::Review { .. } => (Some(Role::Reviewer), &[Pod::Work], true, 60),
            Self::TryChecks { .. } | Self::Check { .. } => {
                (None, &[Pod::Product, Pod::Checks], true, 60)
            }
            Self::LiveCheck => (None, &[Pod::Checks], true, 15),
            Self::Combine { .. } => (None, &[], true, 15),
            Self::Land(_) => (None, &[], false, 15),
        };
        Facts {
            role,
            pods,
            is_secret: pods.contains(&Pod::Checks),
            can_be_stopped,
            time_limit: Duration::from_mins(minutes),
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

    pub(super) fn can_end_with(&self, outcome: &Outcome) -> bool {
        match outcome {
            Outcome::Broken(_) => true,
            // Only core stops work that is not wanted any more, and it asks nobody.
            Outcome::Stopped => false,
            // A judge says who was wrong, and the code host lands a change or refuses it.
            Outcome::Failed => !matches!(self, Self::Judge { .. } | Self::Land(_)),
            Outcome::WrongCheck => matches!(self, Self::Check { .. } | Self::Judge { .. }),
            Outcome::NeedsAnswer(head) => self.can_ask_after(head),
            Outcome::Passed(output) => self.can_leave(output),
        }
    }

    /// The question of a run that sees the hidden checks could give one away.
    fn can_ask_after(&self, head: &Commits) -> bool {
        match self {
            Self::Plan => head.is_empty(),
            Self::Build { base, .. } => have_the_same_repos(base, head),
            Self::WriteChecks { .. }
            | Self::TryChecks { .. }
            | Self::TryAccess
            | Self::Check { .. }
            | Self::Judge { .. }
            | Self::Review { .. }
            | Self::Combine { .. }
            | Self::Land(_)
            | Self::LiveCheck => false,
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
            Self::Build { base, .. } | Self::Combine { base, .. } => {
                matches!(output, Output::Built(head) if have_the_same_repos(base, head))
            }
            Self::Check { .. } => matches!(output, Output::Map(_)),
            Self::Land(_) => matches!(output, Output::Landed(_)),
        }
    }
}

fn have_the_same_repos(base: &Commits, head: &Commits) -> bool {
    head.keys().eq(base.keys())
}
