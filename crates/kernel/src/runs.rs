use alloc::vec::Vec;
use core::time::Duration;

use thiserror::Error;

use crate::{
    actors::Caller,
    approvals::Version,
    commits::CommitHash,
    ids::{PersonId, RunId},
    repos::{Change, Commits, Difference, Part, Repo},
};

mod code;
mod job;

pub use self::{
    code::Start,
    job::{Facts, Intent, Job, Landing, Pod, Purpose, Role},
};

/// Seconds since 1970. The caller reads the clock.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Moment(pub u64);

impl Moment {
    #[must_use]
    pub const fn plus(self, time: Duration) -> Self {
        Self(self.0.saturating_add(time.as_secs()))
    }
}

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
    /// See [`Start`].
    pub main: Commits,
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
    Built(Vec<Part>),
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
    /// The work could not be finished.
    BrokeOff,
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum NotAccepted {
    #[error("this run is over")]
    Ended,
    #[error("this is not a result of this kind of run")]
    WrongResult,
    #[error("this build, or a part of it, changes nothing")]
    NothingNew,
    #[error("this kind of run cannot ask a person")]
    MayNotAsk,
    #[error("this run belongs to somebody else")]
    NotYours,
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum NotSteered {
    #[error("only a plan and a build that core runs take messages")]
    Independent,
    #[error("this run has ended, so its agent reads nothing more")]
    Ended,
}

impl Run {
    #[must_use]
    pub fn is_expired(&self, now: Moment) -> bool {
        self.expires_at <= now
    }

    #[must_use]
    pub const fn is_open(&self) -> bool {
        matches!(self.status, Status::Asked | Status::Started)
    }

    /// Whether a person can comment on what it said. What could tell something about the
    /// hidden checks never counts, also after the issue is closed.
    #[must_use]
    pub fn can_be_quoted(&self) -> bool {
        !self.is_open() && !self.job.facts().is_secret
    }

    /// Whether its agent still reads what a person writes to it.
    ///
    /// # Errors
    ///
    /// Returns an error when the run is over, or nobody may steer it.
    pub fn check_steered(&self, now: Moment) -> Result<(), NotSteered> {
        if self.place != Place::Pod || !self.job.talks_with_people() {
            Err(NotSteered::Independent)
        } else if !self.is_open() || self.is_expired(now) {
            Err(NotSteered::Ended)
        } else {
            Ok(())
        }
    }

    /// What it left behind. None when it did not pass.
    pub(crate) const fn output(&self) -> Option<&Output> {
        if let Status::Ended(Outcome::Passed(output)) = &self.status {
            Some(output)
        } else {
            None
        }
    }

    /// The commit with the hidden checks that it wrote.
    pub(crate) const fn checks(&self) -> Option<&CommitHash> {
        if let Some(Output::Checks(checks)) = self.output() {
            Some(checks)
        } else {
            None
        }
    }

    /// The commits that it built or combined.
    pub(crate) fn change(&self) -> Option<Change> {
        let Output::Built(parts) = self.output()? else {
            return None;
        };
        self.job.change(parts.clone())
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
        self.check_worker(caller, now)?;
        self.accept(outcome)
    }

    /// Whether this caller may ask a person something now.
    ///
    /// # Errors
    ///
    /// Returns an error when the run is over or belongs to somebody else, or may not ask.
    pub fn ask(&self, caller: Caller, now: Moment) -> Result<(), NotAccepted> {
        self.check_worker(caller, now)?;
        if self.job.talks_with_people() {
            Ok(())
        } else {
            Err(NotAccepted::MayNotAsk)
        }
    }

    /// Whether the run is still at work for this caller.
    ///
    /// # Errors
    ///
    /// Returns an error when the run is over or belongs to somebody else.
    pub fn check_worker(&self, caller: Caller, now: Moment) -> Result<(), NotAccepted> {
        let is_theirs = match (self.place, caller) {
            (Place::Pod, Caller::Run(run)) => run == self.id,
            (Place::Local(owner), Caller::Geo(person)) => {
                person == owner && matches!(self.job, Job::Build { .. })
            }
            (Place::Pod | Place::Local(_) | Place::Core, _) => false,
        };
        if !is_theirs {
            Err(NotAccepted::NotYours)
        } else if !self.is_open() || self.is_expired(now) {
            Err(NotAccepted::Ended)
        } else {
            Ok(())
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
        } else if self.built(outcome).is_some_and(|change| !change.is_new()) {
            Err(NotAccepted::NothingNew)
        } else {
            Ok(())
        }
    }

    fn built(&self, outcome: &Outcome) -> Option<Change> {
        let Outcome::Passed(Output::Built(parts)) = outcome else {
            return None;
        };
        self.job.change(parts.clone())
    }
}

pub(crate) fn of_attempt(runs: &[Run], attempt: u32) -> impl DoubleEndedIterator<Item = &Run> {
    runs.iter().filter(move |run| run.attempt == Some(attempt))
}

/// The commits of the newest build, if it passed, before they are combined with main.
pub(crate) fn built(runs: &[Run], attempt: u32) -> Option<Change> {
    of_attempt(runs, attempt)
        .rfind(|run| is_build(run))?
        .change()
}

/// A build that handed in code.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Built<'run> {
    pub run: &'run Run,
    pub change: Change,
    /// Its number among all builds of the issue that did, from 1.
    pub number: u32,
}

/// From old to new.
fn builds(runs: &[Run]) -> Vec<Built<'_>> {
    runs.iter()
        .filter(|run| is_build(run))
        .filter_map(|run| Some((run, run.change()?)))
        .zip(1..)
        .map(|((run, change), number)| Built {
            run,
            change,
            number,
        })
        .collect()
}

/// The build that a question about a merge names. A combination can have the same version,
/// on another base.
#[must_use]
pub fn build_of<'run>(runs: &'run [Run], version: &Version) -> Option<Built<'run>> {
    let mut builds = builds(runs).into_iter();
    builds.rfind(|built| built.change.version() == *version)
}

/// How a commit got to main.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Landed<'run> {
    /// With the last build before it.
    Change(Built<'run>),
    /// It took a change out again.
    Revert,
}

/// None when none of these runs put this commit on main.
#[must_use]
pub fn landed_as<'run>(
    runs: &'run [Run],
    repo: &Repo,
    commit: &CommitHash,
) -> Option<Landed<'run>> {
    let has_landed =
        |run: &&Run| matches!(run.output(), Some(Output::Landed(landed)) if landed == commit);
    let (landing, attempt) = runs.iter().filter(has_landed).find_map(|run| {
        if let Job::Land(landing) = &run.job
            && landing.repo == *repo
        {
            Some((landing, run.attempt))
        } else {
            None
        }
    })?;
    match landing.purpose {
        Purpose::Revert => Some(Landed::Revert),
        Purpose::Change => builds(runs)
            .into_iter()
            .rfind(|built| built.run.attempt == attempt)
            .map(Landed::Change),
    }
}

pub(crate) const fn is_build(run: &Run) -> bool {
    matches!(run.job, Job::Build { .. })
}

/// What each part of a build does. A part that is on main already counts as it landed, because
/// main can move before that.
#[must_use]
pub fn as_landed(runs: &[Run], built: &Built<'_>) -> Vec<Difference> {
    let of_attempt = runs.iter().filter(|run| run.attempt == built.run.attempt);
    let landed: Vec<_> = landings(of_attempt, Purpose::Change)
        .map(Landing::difference)
        .collect();
    let left = built.change.differences().into_iter().skip(landed.len());
    landed.into_iter().chain(left).collect()
}

/// The merge that put the first part of the change on main.
pub(crate) fn first_landing<'run>(
    runs: impl DoubleEndedIterator<Item = &'run Run>,
) -> Option<&'run Landing> {
    landings(runs, Purpose::Change).next()
}

/// The landings that moved main, from old to new.
pub(crate) fn landings<'run>(
    runs: impl DoubleEndedIterator<Item = &'run Run>,
    purpose: Purpose,
) -> impl DoubleEndedIterator<Item = &'run Landing> {
    runs.filter_map(move |run| {
        if let Job::Land(landing) = &run.job
            && landing.purpose == purpose
            && run.output().is_some()
        {
            Some(landing)
        } else {
            None
        }
    })
}

pub(crate) fn failed_landing<'run>(
    mut runs: impl Iterator<Item = &'run Run>,
    purpose: Purpose,
) -> Option<RunId> {
    let has_failed = |run: &&Run| {
        run.status == Status::Ended(Outcome::Failed)
            && matches!(&run.job, Job::Land(landing) if landing.purpose == purpose)
    };
    runs.find(has_failed).map(|run| run.id)
}

/// The run that made the change come out again.
pub(crate) fn reverted_because<'run>(mut runs: impl Iterator<Item = &'run Run>) -> Option<RunId> {
    runs.find_map(|run| match &run.job {
        Job::Combine {
            intent: Intent::Revert { because },
            ..
        } => Some(*because),
        Job::Combine {
            intent: Intent::Change,
            ..
        }
        | Job::Plan
        | Job::WriteChecks { .. }
        | Job::TryChecks { .. }
        | Job::Build { .. }
        | Job::Check { .. }
        | Job::Review { .. }
        | Job::Land(_)
        | Job::LiveCheck => None,
    })
}
