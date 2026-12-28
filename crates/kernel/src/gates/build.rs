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
        Ok(Job::Build {
            base: base(issue, main)?,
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
