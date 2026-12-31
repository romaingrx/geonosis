//! Turns the types of the kernel into those of the API and back, when several subjects
//! need them.

use std::collections::{BTreeMap, BTreeSet};

use api::{
    changes as changes_wire,
    commits::{CommitHash as WireCommit, RepoCommit},
    issues as wire,
    repos::RepoName,
    runs as runs_wire,
};
use kernel::{
    commits::{CommitHash, InvalidCommitHash},
    criteria::Covered,
    issues::IssueState,
    repos::{Commits, InvalidRepo, Repo},
    runs::{Cause, Job, Outcome, Role},
};
use thiserror::Error;

use crate::products::Agent;

#[derive(Debug, Error)]
pub enum InvalidCommits {
    #[error(transparent)]
    Repo(#[from] InvalidRepo),
    #[error(transparent)]
    Commit(#[from] InvalidCommitHash),
    #[error("the repo `{0}` is there twice")]
    Repeated(String),
}

pub(crate) const fn issue_state(state: IssueState) -> wire::IssueState {
    match state {
        IssueState::Plan => wire::IssueState::Plan,
        IssueState::Build => wire::IssueState::Build,
        IssueState::Prove => wire::IssueState::Prove,
        IssueState::Ship => wire::IssueState::Ship,
        IssueState::Closed => wire::IssueState::Closed,
    }
}

pub(crate) const fn run_job(job: &Job) -> runs_wire::Job {
    match job {
        Job::Plan => runs_wire::Job::Plan,
        Job::WriteChecks { .. } => runs_wire::Job::WriteChecks,
        Job::TryChecks { .. } => runs_wire::Job::TryChecks,
        Job::TryAccess => runs_wire::Job::TryAccess,
        Job::Build { .. } => runs_wire::Job::Build,
        Job::Check { .. } => runs_wire::Job::Check,
        Job::Judge { .. } => runs_wire::Job::Judge,
        Job::Review { .. } => runs_wire::Job::Review,
        Job::Combine { .. } => runs_wire::Job::Combine,
        Job::Land(_) => runs_wire::Job::Land,
        Job::LiveCheck => runs_wire::Job::LiveCheck,
    }
}

pub(crate) const fn run_outcome(
    outcome: &Outcome,
) -> (runs_wire::Outcome, Option<runs_wire::Cause>) {
    match outcome {
        Outcome::Passed(_) => (runs_wire::Outcome::Passed, None),
        Outcome::Failed => (runs_wire::Outcome::Failed, None),
        Outcome::WrongCheck => (runs_wire::Outcome::WrongCheck, None),
        Outcome::Broken(cause) => (runs_wire::Outcome::Broken, Some(run_cause(*cause))),
        Outcome::Stopped => (runs_wire::Outcome::Stopped, None),
    }
}

const fn run_cause(cause: Cause) -> runs_wire::Cause {
    match cause {
        Cause::Lost => runs_wire::Cause::Lost,
        Cause::TimedOut => runs_wire::Cause::TimedOut,
        Cause::Refused => runs_wire::Cause::Refused,
        Cause::Unusable => runs_wire::Cause::Unusable,
    }
}

pub(crate) fn covered(covers: &[changes_wire::Covered]) -> BTreeSet<Covered> {
    covers
        .iter()
        .cloned()
        .map(|one| match one {
            changes_wire::Covered::Criterion { id, revision } => {
                Covered::Criterion { id, revision }
            }
            changes_wire::Covered::Promise { id, text } => Covered::Promise { id, text },
        })
        .collect()
}

pub(crate) fn covers(covered: &BTreeSet<Covered>) -> Vec<changes_wire::Covered> {
    covered
        .iter()
        .cloned()
        .map(|one| match one {
            Covered::Criterion { id, revision } => {
                changes_wire::Covered::Criterion { id, revision }
            }
            Covered::Promise { id, text } => changes_wire::Covered::Promise { id, text },
        })
        .collect()
}

pub(crate) fn code(commits: &Commits) -> Vec<RepoCommit> {
    commits
        .iter()
        .map(|(repo, commit)| RepoCommit {
            repo: RepoName(repo.as_str().to_owned()),
            commit: WireCommit(commit.as_str().to_owned()),
        })
        .collect()
}

/// None for a job without an agent.
pub(crate) fn run_agent(job: &Job, agent: Agent) -> Option<runs_wire::Agent> {
    Some(runs_wire::Agent {
        role: match job.facts().role? {
            Role::Planner => runs_wire::Role::Planner,
            Role::Checker => runs_wire::Role::Checker,
            Role::Builder => runs_wire::Role::Builder,
            Role::Reviewer => runs_wire::Role::Reviewer,
        },
        harness: agent.harness,
        provider: agent.provider,
        model: agent.model,
        effort: agent.effort,
    })
}

pub(crate) fn commits(code: &[RepoCommit]) -> Result<Commits, InvalidCommits> {
    let mut commits = BTreeMap::new();
    for RepoCommit { repo, commit } in code {
        let hash = CommitHash::parse(&commit.0)?;
        if commits.insert(Repo::parse(&repo.0)?, hash).is_some() {
            return Err(InvalidCommits::Repeated(repo.0.clone()));
        }
    }
    Ok(commits)
}
