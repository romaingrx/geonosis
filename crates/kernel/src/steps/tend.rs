use crate::{
    gates::{Gap, gaps},
    issues::{Issue, IssueState, OwnerAccess},
    runs::{Cause, Job, Outcome, Place, Run, Status},
    steps::{Launch, Seen, Step, World},
};

/// Stops what is done for an owner without access, and then gives the issue away. A landing
/// goes on, because only core works on it.
pub(super) fn give_away(issue: &Issue) -> Option<Step> {
    let OwnerAccess::Lost { successor } = issue.owner_access else {
        return None;
    };
    if issue.state == IssueState::Closed {
        return None;
    }
    let is_for_owner = |run: &&Run| {
        run.is_open()
            && match run.place {
                Place::Pod => true,
                Place::Local(person) => person == issue.owner,
                Place::Core => false,
            }
    };
    match issue.runs.iter().find(is_for_owner) {
        Some(run) => Some(Step::End(run.id, Outcome::Stopped)),
        None => successor.map(Step::GiveTo),
    }
}

/// Brings one run in line with what happened outside.
pub(super) fn tend(issue: &Issue, run: &Run, world: &World) -> Option<Step> {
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
        (None, _) => tend_unseen(issue, run, world),
    }
}

/// A run without a trace outside. A person's own machine never leaves one.
fn tend_unseen(issue: &Issue, run: &Run, world: &World) -> Option<Step> {
    let end = |outcome| Some(Step::End(run.id, outcome));
    let launch = |launch| Some(Step::Launch(launch));
    let job = &run.job;
    match run.place {
        Place::Local(_) => None,
        Place::Pod if run.status == Status::Started => end(Outcome::Broken(Cause::Lost)),
        Place::Pod | Place::Core if issue.is_held() && !job.runs_while_held() => None,
        Place::Pod | Place::Core => match job {
            Job::Land(landing) => match gaps(&without(issue, run), &world.main).as_slice() {
                [Gap::Missing(wanted)] if wanted == job => launch(Launch::Land {
                    run: run.id,
                    landing: landing.clone(),
                }),
                [Gap::UnknownMain(_) | Gap::Busy(_)] => None,
                _ => end(Outcome::Stopped),
            },
            Job::Combine { intent, base } => match issue.combination(*intent) {
                Some(combination) => launch(Launch::Combine {
                    run: run.id,
                    combination,
                    base: base.clone(),
                }),
                None => end(Outcome::Broken(Cause::Unusable)),
            },
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::TryAccess
            | Job::Build { .. }
            | Job::Check { .. }
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::LiveCheck => launch(Launch::Pod(run.clone())),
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

pub(super) fn stop_open_run(runs: &[Run], world: &World) -> Option<Step> {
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
