use alloc::vec::Vec;

use crate::{
    commits::CommitHash,
    gates::{Gap, approval, done},
    issues::Issue,
    runs::{Job, Run},
};

pub(super) fn gaps(issue: &Issue) -> Vec<Gap> {
    let goal = approval::goal(issue);
    // Only a plan names what blocks the issue, so the next one can take it back.
    if let Err(gap) = done(issue, &Job::Plan) {
        return goal.into_iter().chain([gap]).collect();
    }
    if !issue.blocked_by.is_empty() {
        return [Gap::Blocked(issue.blocked_by.clone())].into();
    }
    let mut gaps: Vec<_> = goal.into_iter().collect();
    if issue.covers.is_empty() || issue.repos.is_empty() {
        gaps.push(Gap::NothingPlanned);
        return gaps;
    }
    if let Some(planned) = &issue.map.planned {
        gaps.extend(approval::map_change(issue, planned));
    }
    let tried = done(issue, &write_checks(issue))
        .and_then(|run| run.checks().ok_or(Gap::Failed(run.id)))
        .and_then(|checks| done(issue, &try_checks(checks)));
    gaps.extend(tried.err());
    gaps.extend(done(issue, &Job::TryAccess).err());
    gaps
}

/// What a later state may no longer build on: checks for another plan, or a goal without
/// a yes. After a part has landed, the change is finished or taken out as it was planned.
pub(super) fn overtaken(issue: &Issue) -> Option<Gap> {
    let is_good = |run: &Run| run.job == write_checks(issue) && is_tried(issue, run);
    if !issue.has_landed() && !issue.last_checks().is_some_and(is_good) {
        Some(Gap::Outdated)
    } else if approval::can_still_be_refused(&issue.runs, issue.attempt) {
        approval::goal(issue)
    } else {
        None
    }
}

fn write_checks(issue: &Issue) -> Job {
    Job::WriteChecks {
        covers: issue.covers.clone(),
        interface: issue.goal.as_ref().map(|goal| goal.interface.clone()),
    }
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
