use alloc::{
    collections::{BTreeMap, BTreeSet},
    vec::Vec,
};

use thiserror::Error;

use crate::{
    approvals::Version,
    gates::{Approval, Builder, Gap, Issue, Main},
    ids::{PersonId, RunId},
    issues::IssueState,
    runs::{Cause, Intent, Job, Moment, Outcome, Place, Run, Status},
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
    /// Starts the run outside.
    Launch(RunId),
    MarkStarted(RunId),
    End(RunId, Outcome),
    /// Deletes the pod of a run that has ended.
    Remove(RunId),
    Ask(Question),
    Advance(IssueState),
    /// Begins the next attempt.
    Back {
        to: IssueState,
        blame: Blame,
    },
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
    Approve {
        approval: Approval,
        version: Version,
        owners: BTreeSet<PersonId>,
    },
    /// Something that the factory cannot solve alone.
    Help(Gap),
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum NotClaimed {
    #[error("this issue is not ready to be built")]
    NotReady,
    #[error("somebody else is building this issue")]
    Taken,
    #[error("the work on this issue is on hold")]
    OnHold,
}

/// Failures of the builder before a person is asked.
pub const FAILURE_LIMIT: u32 = 3;
/// Times that an issue goes back, for any reason, before a person is asked.
pub const RETURN_LIMIT: u32 = 10;

#[must_use]
pub fn next_step(issue: &Issue, world: &World) -> Step {
    if let Some(step) = issue.runs.iter().find_map(|run| tend(issue, run, world)) {
        return step;
    }
    if issue.state == IssueState::Closed {
        return Step::Wait;
    }
    let gaps = issue.gaps(&world.main);
    if issue.is_held() {
        return gaps
            .into_iter()
            .find_map(|gap| match gap {
                Gap::Missing(job) if job.runs_while_held() => Some(Step::Start(job)),
                // A broken change is on main and does not come out alone.
                Gap::Failed(id) | Gap::Stuck(id)
                    if !issue.undecided
                        && issue.has_landed()
                        && issue.run(id).is_some_and(|run| run.job.runs_while_held()) =>
                {
                    Some(Step::Ask(Question::Help(gap)))
                }
                Gap::Missing(_)
                | Gap::Blocked(_)
                | Gap::NothingPlanned
                | Gap::Unapproved { .. }
                | Gap::Outdated
                | Gap::Open(_)
                | Gap::Failed(_)
                | Gap::Stuck(_)
                | Gap::MapUnchanged(_)
                | Gap::UnknownMain(_)
                | Gap::Busy(_)
                | Gap::TooManyAttempts => None,
            })
            .unwrap_or(Step::Wait);
    }
    if gaps.is_empty() {
        return Step::Advance(issue.state.next());
    }
    let steps: Vec<Step> = gaps
        .into_iter()
        .filter_map(|gap| close(issue, gap))
        .collect();
    // Nothing else starts in an attempt that is over, and two attempts never overlap.
    match steps.iter().find(|step| matches!(step, Step::Back { .. })) {
        Some(back) => {
            stop_open_run(&issue.runs, world).unwrap_or_else(|| patient(issue, back.clone()))
        }
        None => steps.into_iter().next().unwrap_or(Step::Wait),
    }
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
    match issue.gaps(main).into_iter().next() {
        Some(Gap::Missing(job @ Job::Build { .. })) => Ok(job),
        Some(Gap::Open(_)) => Err(NotClaimed::Taken),
        Some(
            Gap::Missing(_)
            | Gap::Blocked(_)
            | Gap::NothingPlanned
            | Gap::Unapproved { .. }
            | Gap::Outdated
            | Gap::Failed(_)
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

/// Brings one run in line with what happened outside.
fn tend(issue: &Issue, run: &Run, world: &World) -> Option<Step> {
    let seen = world.seen.get(&run.id);
    if !run.is_open() {
        return (run.place == Place::Pod && seen.is_some()).then_some(Step::Remove(run.id));
    }
    let end = |outcome| Some(Step::End(run.id, outcome));
    if issue.state == IssueState::Closed {
        return stop(run, world);
    }
    match (seen, &run.job) {
        (Some(Seen::Finished(outcome)), _) if run.accept(outcome).is_ok() => end(outcome.clone()),
        (Some(Seen::Finished(_)), _) => end(Outcome::Broken(Cause::Unusable)),
        (Some(Seen::Running), _) if run.status == Status::Asked => Some(Step::MarkStarted(run.id)),
        // The code host can still land it, so only its answer ends the run.
        (Some(Seen::Running), job) if !job.facts().can_be_stopped => None,
        (Some(Seen::Running) | None, _) if run.expires_at <= world.now => {
            end(Outcome::Broken(Cause::TimedOut))
        }
        (Some(Seen::Running), _) => None,
        (None, job) => match run.place {
            Place::Local(_) => None,
            Place::Pod if run.status == Status::Started => end(Outcome::Broken(Cause::Lost)),
            Place::Pod | Place::Core if issue.is_held() && !job.runs_while_held() => None,
            Place::Pod | Place::Core => match job {
                Job::Land(_) => match without(issue, run).gaps(&world.main).as_slice() {
                    [Gap::Missing(wanted)] if wanted == job => Some(Step::Launch(run.id)),
                    [Gap::UnknownMain(_) | Gap::Busy(_)] => None,
                    _ => end(Outcome::Stopped),
                },
                Job::Plan
                | Job::WriteChecks { .. }
                | Job::TryChecks { .. }
                | Job::TryAccess
                | Job::Build { .. }
                | Job::Check { .. }
                | Job::Judge { .. }
                | Job::Review { .. }
                | Job::Combine { .. }
                | Job::LiveCheck => Some(Step::Launch(run.id)),
            },
        },
    }
}

/// The issue before this run was saved. A landing that nobody sent yet has to pass its
/// gate again, because a yes can be taken back until then.
fn without(issue: &Issue, run: &Run) -> Issue {
    let mut before = issue.clone();
    before.runs.retain(|other| other.id != run.id);
    before
}

/// None when nothing keeps an open gate closed but time or another person.
fn close(issue: &Issue, gap: Gap) -> Option<Step> {
    match gap {
        Gap::Open(_) | Gap::UnknownMain(_) | Gap::Busy(_) => None,
        Gap::Blocked(_) => Some(Step::Wait),
        Gap::NothingPlanned => Some(back(IssueState::Plan, Blame::Build)),
        Gap::Outdated => Some(back(IssueState::Plan, Blame::Nobody)),
        Gap::MapUnchanged(_) => Some(back(IssueState::Build, Blame::Build)),
        Gap::Stuck(_) | Gap::TooManyAttempts => Some(Step::Ask(Question::Help(gap))),
        Gap::Missing(Job::Build { .. }) if issue.builder == Builder::Claim => None,
        Gap::Missing(job) => Some(Step::Start(job)),
        Gap::Unapproved {
            approval,
            version,
            owners,
        } => Some(if issue.is_refused(approval, &version) {
            match approval {
                // The goal itself has to change first.
                Approval::Goal => Step::Wait,
                Approval::MapChange => back(IssueState::Plan, Blame::Nobody),
                Approval::Merge => back(IssueState::Build, Blame::Nobody),
            }
        } else {
            Step::Ask(Question::Approve {
                approval,
                version,
                owners,
            })
        }),
        Gap::Failed(id) => failed(issue, id),
    }
}

fn failed(issue: &Issue, id: RunId) -> Option<Step> {
    let run = issue.run(id)?;
    let wrong_check = run.status == Status::Ended(Outcome::WrongCheck);
    match &run.job {
        // To go back would forget what is on main.
        _ if issue.has_landed() => Some(Step::Ask(Question::Help(Gap::Failed(id)))),
        _ if wrong_check => Some(back(IssueState::Plan, Blame::Nobody)),
        Job::Check { .. } => match issue.done(&Job::Judge { check: id }) {
            Ok(_) => Some(back(IssueState::Build, Blame::Build)),
            Err(Gap::Failed(_)) => Some(back(IssueState::Plan, Blame::Nobody)),
            Err(gap) => close(issue, gap),
        },
        Job::Build { .. } | Job::Review { .. } | Job::LiveCheck => {
            Some(back(IssueState::Build, Blame::Build))
        }
        Job::Combine {
            intent: Intent::Change,
            ..
        } => Some(back(IssueState::Build, Blame::Nobody)),
        // Weak checks have to be written again.
        Job::TryChecks { .. } => Some(back(IssueState::Plan, Blame::Nobody)),
        Job::Plan
        | Job::WriteChecks { .. }
        | Job::TryAccess
        | Job::Judge { .. }
        | Job::Combine {
            intent: Intent::Revert { .. } | Intent::Publish,
            ..
        }
        | Job::Land(_) => Some(Step::Ask(Question::Help(Gap::Failed(id)))),
    }
}

/// Asks a person when going back again would not help.
fn patient(issue: &Issue, back: Step) -> Step {
    let last = |count: u32, limit: u32| count.saturating_add(1) >= limit;
    let blamed = matches!(
        back,
        Step::Back {
            blame: Blame::Build,
            ..
        }
    );
    if (blamed && last(issue.failures, FAILURE_LIMIT)) || last(issue.returns, RETURN_LIMIT) {
        Step::Ask(Question::Help(Gap::TooManyAttempts))
    } else {
        back
    }
}

const fn back(to: IssueState, blame: Blame) -> Step {
    Step::Back { to, blame }
}

fn stop_open_run(runs: &[Run], world: &World) -> Option<Step> {
    let run = runs.iter().find(|run| run.is_open())?;
    Some(stop(run, world).unwrap_or(Step::Wait))
}

/// A landing that the code host knows can still move main, so it is not stopped.
fn stop(run: &Run, world: &World) -> Option<Step> {
    let outcome = match world.seen.get(&run.id) {
        Some(Seen::Running) if !run.job.facts().can_be_stopped => return None,
        Some(Seen::Finished(outcome)) if !run.job.facts().can_be_stopped => outcome.clone(),
        Some(_) | None => Outcome::Stopped,
    };
    Some(Step::End(run.id, outcome))
}
