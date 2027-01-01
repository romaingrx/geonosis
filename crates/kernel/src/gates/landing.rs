use crate::{
    gates::{
        Gap, Main,
        build::{base, built},
        done,
        evidence::Evidence,
        prove::checked,
    },
    issues::Issue,
    repos::{Change, Commits, Repo},
    runs::{Intent, Job, Landing, Purpose},
};

/// Lands one repo after the other. Each time main moves, the commits are made and
/// checked again on top of it.
pub(super) fn landed(issue: &Issue, intent: Intent, main: &Main) -> Evidence<()> {
    let purpose = intent.purpose();
    let Some(repo) = next_repo(issue, purpose) else {
        return Ok(());
    };
    // It counts wherever main is now.
    if let Some(failed) = issue.failed_landing(purpose) {
        return Err(Gap::Failed(failed));
    }
    if main.busy.contains(repo) {
        return Err(Gap::Busy(repo.clone()));
    }
    let base = base(issue, main)?;
    // A request that was sent counts with the main that it was made for.
    if let Some(open) = issue.attempt_runs().find(|run| {
        run.is_open() && matches!(&run.job, Job::Land(landing) if landing.purpose == purpose)
    }) {
        return Err(Gap::Open(open.id));
    }
    let change = combined(issue, intent, base, main)?;
    let proof = match intent {
        Intent::Revert { because } => because,
        Intent::Change => checked(issue, &change)?,
    };
    // Never missing: `base` names every repo of the issue, and a run is accepted only with
    // a head for each repo of its base.
    let (Some(from), Some(to)) = (change.base.get(repo), change.head.get(repo)) else {
        return Err(Gap::UnknownMain(repo.clone()));
    };
    let run = done(
        issue,
        &Job::Land(Landing {
            purpose,
            repo: repo.clone(),
            base: from.clone(),
            head: to.clone(),
            proof,
        }),
    )?;
    // Never reached: `next_repo` leaves out each repo with a landing that passed.
    Err(Gap::Failed(run.id))
}

fn combined(issue: &Issue, intent: Intent, base: Commits, main: &Main) -> Evidence<Change> {
    if intent == Intent::Change {
        let change = built(issue, main)?;
        if change.base == base {
            return Ok(change);
        }
    }
    let run = done(issue, &Job::Combine { intent, base })?;
    run.change().ok_or(Gap::Failed(run.id))
}

/// A revert goes through the repos backwards, and only through those that landed.
fn next_repo(issue: &Issue, purpose: Purpose) -> Option<&Repo> {
    let is_open = |repo: &&Repo| !issue.is_landed(purpose, repo);
    match purpose {
        Purpose::Change => issue.repos.iter().find(is_open),
        Purpose::Revert => issue
            .repos
            .iter()
            .rev()
            .filter(|repo| issue.is_landed(Purpose::Change, repo))
            .find(is_open),
    }
}
