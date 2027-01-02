use alloc::vec::Vec;

use crate::{
    commits::CommitHash,
    gates::{Gap, approval, done, evidence::Evidence},
    issues::{Basis, Issue, Proving},
    runs::{Job, Run},
};

pub(super) fn gaps(issue: &Issue) -> Vec<Gap> {
    let mut gaps: Vec<_> = approval::goal(issue).into_iter().collect();
    // Only a plan names what blocks the issue, so the next one can take it back.
    if let Err(gap) = done(issue, &Job::Plan) {
        gaps.push(gap);
        return gaps;
    }
    if !issue.blocked_by.is_empty() {
        return [Gap::Blocked(issue.blocked_by.clone())].into();
    }
    if issue.covers.is_empty() || issue.repos.is_empty() {
        gaps.push(Gap::NothingPlanned);
        return gaps;
    }
    if let Some(planned) = &issue.map.planned {
        gaps.extend(approval::map_change(issue, planned));
    }
    gaps.extend(ready_to_prove(issue).err());
    gaps
}

fn ready_to_prove(issue: &Issue) -> Evidence<()> {
    match &issue.proving {
        Proving::HiddenChecks => {
            let run = done(issue, &write_checks(issue))?;
            let checks = run.checks().ok_or(Gap::Failed(run.id))?;
            done(issue, &try_checks(checks)).map(drop)
        }
        Proving::RepoChecks { planned_for } if *planned_for == Some(issue.basis()) => Ok(()),
        Proving::RepoChecks { .. } => Err(Gap::Outdated),
    }
}

/// What a later state may no longer build on: checks or a plan for another goal, or a goal
/// without a yes. After a part has landed, the change is finished or taken out as it was planned.
pub(super) fn overtaken(issue: &Issue) -> Option<Gap> {
    let is_good = |run: &Run| run.job == write_checks(issue) && is_tried(issue, run);
    let is_current = match &issue.proving {
        Proving::HiddenChecks => issue.last_checks().is_some_and(is_good),
        Proving::RepoChecks { .. } => ready_to_prove(issue).is_ok(),
    };
    if !issue.has_landed() && !is_current {
        Some(Gap::Outdated)
    } else if approval::can_still_be_refused(&issue.runs, issue.attempt) {
        approval::goal(issue)
    } else {
        None
    }
}

fn write_checks(issue: &Issue) -> Job {
    let Basis { covers, interface } = issue.basis();
    Job::WriteChecks { covers, interface }
}

fn try_checks(checks: &CommitHash) -> Job {
    Job::TryChecks {
        checks: checks.clone(),
    }
}

/// Checks that finish late, after the issue left Plan, were never tried.
fn is_tried(issue: &Issue, wrote: &Run) -> bool {
    wrote.checks().map(try_checks).is_some_and(|wanted| {
        issue
            .runs
            .iter()
            .any(|run| run.job == wanted && run.output().is_some())
    })
}
