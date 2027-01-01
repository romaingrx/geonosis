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
        if let Some(unfinished) = issue.unfinished_build() {
            return Ok(Job::Build {
                start: unfinished.head(),
                base: unfinished.base,
            });
        }
        let base = base(issue, main)?;
        Ok(Job::Build {
            start: base.clone(),
            base,
        })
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
