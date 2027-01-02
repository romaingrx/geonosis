use alloc::collections::BTreeSet;

use crate::{
    gates::{Gap, Main, build::base, done, evidence::Evidence, prove::checked},
    issues::{Issue, Proving},
    repos::{Change, Commits, Difference},
    runs::{Intent, Job, Landing, Run},
};

/// Lands one part after the other. When something else moves main, the parts that are left
/// are made and checked again on top of it.
pub(super) fn landed(issue: &Issue, intent: Intent, main: &Main) -> Evidence<()> {
    let purpose = intent.purpose();
    let left = issue.edits(intent);
    let Some(next) = left.first() else {
        return Ok(());
    };
    // It counts wherever main is now.
    if let Some(failed) = issue.failed_landing(purpose) {
        return Err(Gap::Failed(failed));
    }
    let next_repo = &next.difference().repo;
    if main.busy.contains(next_repo) {
        return Err(Gap::Busy(next_repo.clone()));
    }
    let main = base(issue, main)?;
    // A request that was sent counts with the main that it was made for.
    if let Some(open) = issue.attempt_runs().find(|run| {
        run.is_open() && matches!(&run.job, Job::Land(landing) if landing.purpose == purpose)
    }) {
        return Err(Gap::Open(open.id));
    }
    let (change, Difference { repo, base, head }) = made(issue, intent, left.len(), main)?;
    let (proof, checked_repos) = match (intent, &issue.proving) {
        // A broken main cannot wait for a rule.
        (Intent::Revert { because }, _) => (because, BTreeSet::new()),
        (Intent::Change, Proving::HiddenChecks) => (checked(issue, &change)?, BTreeSet::new()),
        (Intent::Change, Proving::RepoChecks { .. }) => (
            checked(issue, &change)?,
            issue.repos.iter().cloned().collect(),
        ),
    };
    let run = done(
        issue,
        &Job::Land(Landing {
            purpose,
            repo,
            base,
            head,
            proof,
            checked_repos,
        }),
    )?;
    // Never reached: a landing that passed is not left.
    Err(Gap::Failed(run.id))
}

/// The commits for main as it is now, and the part that lands next.
fn made(
    issue: &Issue,
    intent: Intent,
    left: usize,
    main: Commits,
) -> Evidence<(Change, Difference)> {
    let next = |change: Change| {
        let landed = change.parts.len().checked_sub(left)?;
        let part = change.differences().into_iter().nth(landed)?;
        (change.after(landed) == main).then_some((change, part))
    };
    let combined = issue
        .attempt_runs()
        .rev()
        .filter(|run| matches!(run.job, Job::Combine { intent: other, .. } if other == intent))
        .filter_map(Run::change);
    let built = issue.built().filter(|_| intent == Intent::Change);
    if let Some(found) = combined.chain(built).find_map(next) {
        return Ok(found);
    }
    let run = done(issue, &Job::Combine { intent, base: main })?;
    // It has another number of parts than what it was made from.
    Err(Gap::Failed(run.id))
}
