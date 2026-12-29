use crate::{
    gates::{
        Gap, Main,
        evidence::{Evidence, newest},
    },
    issues::Issue,
    repos::{Change, Commits},
    runs::Job,
};

pub(super) fn built(issue: &Issue, main: &Main) -> Evidence<Change> {
    let is_build = |job: &Job| matches!(job, Job::Build { .. });
    let run = newest(issue, is_build, || {
        // Commits on an older main need the base that they were made on.
        let Change { base, head: start } = if let Some(unfinished) = issue.unfinished_build() {
            unfinished
        } else {
            let base = base(issue, main)?;
            Change {
                head: base.clone(),
                base,
            }
        };
        Ok(Job::Build { base, start })
    })?;
    run.change().ok_or(Gap::Failed(run.id))
}

/// Where main is now, in each repo of the issue.
pub(super) fn base(issue: &Issue, main: &Main) -> Evidence<Commits> {
    issue
        .repos
        .iter()
        .map(|repo| match main.commits.get(repo) {
            Some(commit) => Ok((repo.clone(), commit.clone())),
            None => Err(Gap::UnknownMain(repo.clone())),
        })
        .collect()
}
