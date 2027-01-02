use alloc::vec::Vec;

use crate::{
    gates::{Approval, Gap, Unapproved, gaps, is_refused},
    ids::RunId,
    issues::{Builder, Fault, Issue, IssueState},
    runs::{Intent, Job, Landing, Outcome, Purpose, Run, Status},
    steps::{
        Blame, Question, Step, World,
        tend::{give_away, stop_open_run, tend},
    },
};

/// Failures of the builder before a person is asked.
pub const FAILURE_LIMIT: u32 = 3;
/// Times that an issue goes back, for any reason, before a person is asked.
pub const RETURN_LIMIT: u32 = 10;

#[must_use]
pub fn next_step(issue: &Issue, world: &World) -> Step {
    if let Some(step) = give_away(issue) {
        return step;
    }
    if let Some(step) = issue.runs.iter().find_map(|run| tend(issue, run, world)) {
        return step;
    }
    let Some(next) = issue.state.next() else {
        return Step::Wait;
    };
    let gaps = gaps(issue, &world.main);
    if issue.is_held() {
        return gaps
            .into_iter()
            .find_map(|gap| close_while_held(issue, gap))
            .unwrap_or(Step::Wait);
    }
    if let Some(check) = issue.failed_check() {
        return after_failed_check(issue, check, world);
    }
    if gaps.is_empty() {
        return Step::Advance(next);
    }
    let steps: Vec<Step> = gaps
        .into_iter()
        .filter_map(|gap| close(issue, gap))
        .collect();
    // Nothing else starts in an attempt that is over, and two attempts never overlap.
    let over = steps.iter().find_map(|step| {
        if let Step::Back { to, blame } = *step {
            Some((to, blame))
        } else {
            None
        }
    });
    match over {
        Some((to, blame)) => give_up_attempt(issue, to, blame, world),
        None => steps.into_iter().next().unwrap_or(Step::Wait),
    }
}

fn after_failed_check(issue: &Issue, check: RunId, world: &World) -> Step {
    match issue.faults.get(&check) {
        // A landing that the code host knows can still succeed, and then no answer counts.
        None if issue.runs.iter().any(is_open_landing) => Step::Wait,
        None => Step::Ask(Question::WhoWasWrong(check)),
        Some(Fault::Change) => give_up_attempt(issue, IssueState::Build, Blame::Build, world),
        Some(Fault::Checks) => give_up_attempt(issue, IssueState::Plan, Blame::Nobody, world),
    }
}

const fn is_open_landing(run: &Run) -> bool {
    run.is_open() && matches!(run.job, Job::Land(_))
}

fn give_up_attempt(issue: &Issue, to: IssueState, blame: Blame, world: &World) -> Step {
    stop_open_run(&issue.runs, world).unwrap_or_else(|| back_or_help(issue, to, blame))
}

/// Only work that takes a broken change out goes on.
fn close_while_held(issue: &Issue, gap: Gap) -> Option<Step> {
    match gap {
        Gap::Missing(job) if job.runs_while_held() && issue.accepts_work_in(job.place()) => {
            Some(Step::Start(*job))
        }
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
        | Gap::Unapproved(_)
        | Gap::Outdated
        | Gap::Open(_)
        | Gap::Failed(_)
        | Gap::Stuck(_)
        | Gap::MapUnchanged(_)
        | Gap::UnknownMain(_)
        | Gap::Busy(_)
        | Gap::TooManyAttempts => None,
    }
}

/// None when only time or another person closes this gap, so the next gap can go on.
/// After a `Wait` no later gap starts work, but a `Back` still wins.
fn close(issue: &Issue, gap: Gap) -> Option<Step> {
    match gap {
        Gap::Open(_) | Gap::UnknownMain(_) | Gap::Busy(_) => None,
        Gap::Blocked(_) => Some(Step::Wait),
        Gap::NothingPlanned => Some(back(IssueState::Plan, Blame::Build)),
        Gap::Outdated => Some(back(IssueState::Plan, Blame::Nobody)),
        Gap::MapUnchanged(_) => Some(back(IssueState::Build, Blame::Build)),
        Gap::Stuck(_) | Gap::TooManyAttempts => Some(Step::Ask(Question::Help(gap))),
        Gap::Missing(job)
            if matches!(*job, Job::Build { .. }) && issue.builder == Builder::Claim =>
        {
            None
        }
        Gap::Missing(job) => Some(Step::Start(*job)),
        Gap::Unapproved(unapproved) => Some(ask(issue, unapproved)),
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
        // `next_step` asks about it before it looks at the gaps.
        Job::Check { .. } => None,
        Job::Build { .. }
        | Job::Compare { .. }
        | Job::Review { .. }
        | Job::Land(Landing {
            purpose: Purpose::Change,
            ..
        })
        | Job::LiveCheck => Some(back(IssueState::Build, Blame::Build)),
        Job::Combine {
            intent: Intent::Change,
            ..
        } => Some(back(IssueState::Build, Blame::Nobody)),
        // Weak checks have to be written again.
        Job::TryChecks { .. } => Some(back(IssueState::Plan, Blame::Nobody)),
        Job::Plan
        | Job::WriteChecks { .. }
        | Job::Combine {
            intent: Intent::Revert { .. },
            ..
        }
        | Job::Land(Landing {
            purpose: Purpose::Revert,
            ..
        }) => Some(Step::Ask(Question::Help(Gap::Failed(id)))),
    }
}

/// Asks the owners, unless one of them said no already.
fn ask(issue: &Issue, unapproved: Unapproved) -> Step {
    if !is_refused(issue, &unapproved) {
        return Step::Ask(Question::Approve(unapproved));
    }
    match unapproved.approval {
        // The goal itself has to change first.
        Approval::Goal => Step::Wait,
        Approval::MapChange => back(IssueState::Plan, Blame::Nobody),
        Approval::Merge => back(IssueState::Build, Blame::Nobody),
    }
}

/// Asks a person when going back again would not help.
fn back_or_help(issue: &Issue, to: IssueState, blame: Blame) -> Step {
    let last = |count: u32, limit: u32| count.saturating_add(1) >= limit;
    let failed_often = blame == Blame::Build && last(issue.failures, FAILURE_LIMIT);
    if failed_often || last(issue.returns, RETURN_LIMIT) {
        Step::Ask(Question::Help(Gap::TooManyAttempts))
    } else {
        back(to, blame)
    }
}

const fn back(to: IssueState, blame: Blame) -> Step {
    Step::Back { to, blame }
}
