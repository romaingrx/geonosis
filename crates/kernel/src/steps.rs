use alloc::collections::BTreeMap;
use alloc::vec::Vec;

use crate::{
    gates::{Gap, Main, Unapproved},
    ids::{PersonId, RunId},
    issues::IssueState,
    repos::{Commits, Edit},
    runs::{Job, Landing, Moment, Outcome, Run},
};

mod claim;
mod decide;
mod setback;
mod tend;

pub use self::{
    claim::{NotClaimed, can_be_dropped, claim},
    decide::{FAILURE_LIMIT, RETURN_LIMIT, next_step},
    setback::Setback,
};

/// What core sees outside at this moment. When it cannot look, it takes no step.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct World {
    pub now: Moment,
    pub main: Main,
    /// Runs that left a trace: a pod that exists, or a landing that the code host knows. The
    /// name of a pod and of a landing comes from the id of its run.
    pub seen: BTreeMap<RunId, Seen>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Seen {
    Running,
    Finished(Outcome),
}

/// The one thing that core does next for an issue. When core stops in the middle of
/// it, the same step comes out again.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Step {
    Wait,
    /// Saves a new run. Nothing starts outside yet.
    Start(Job),
    /// Starts a run outside.
    Launch(Launch),
    MarkStarted(RunId),
    End(RunId, Outcome),
    /// Deletes the pod of a run that has ended.
    Remove(RunId),
    Ask(Question),
    /// Makes this person the owner, and asks them what the last owner did not answer.
    GiveTo(PersonId),
    Advance(IssueState),
    /// Begins the next attempt.
    Back {
        to: IssueState,
        blame: Blame,
    },
}

/// What to send outside.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Launch {
    /// To the pods.
    Pod(Run),
    Combine {
        run: RunId,
        edits: Vec<Edit>,
        base: Commits,
    },
    Land {
        run: RunId,
        landing: Landing,
    },
}

impl Launch {
    #[must_use]
    pub const fn run(&self) -> RunId {
        match self {
            Self::Pod(run) => run.id,
            Self::Combine { run, .. } | Self::Land { run, .. } => *run,
        }
    }
}

/// Whether the builder made the mistake that sends an issue back.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Blame {
    /// Counts for the limit on failures.
    Build,
    Nobody,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Question {
    Approve(Unapproved),
    /// Something that the factory cannot solve alone.
    Help(Gap),
    /// The hidden checks failed in this run.
    WhoWasWrong(RunId),
}
