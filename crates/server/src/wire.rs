//! Turns the types of the kernel into those of the API and back, when several subjects
//! need them.

use std::collections::BTreeSet;

use api::{
    changes as changes_wire,
    code::LastBuild,
    commits::{BuiltPart, CommitHash as WireCommit, PartDifference, RepoCommit},
    feed, issues as wire,
    repos::RepoName,
    runs as runs_wire,
};
use kernel::{
    commits::{CommitHash, InvalidCommitHash},
    criteria::Covered,
    issues::IssueState,
    repos::{Change, Commits, Difference, InvalidRepo, Part, Repo},
    runs::{Built, Cause, Job, Outcome, Role},
    steps::Setback,
};
use thiserror::Error;

use crate::{keys::Key as _, setups::Agent};

#[derive(Debug, Error)]
pub enum InvalidCommits {
    #[error(transparent)]
    Repo(#[from] InvalidRepo),
    #[error(transparent)]
    Commit(#[from] InvalidCommitHash),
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

pub(crate) fn setback(setback: &Setback) -> feed::Setback {
    match setback {
        Setback::Build(run) => feed::Setback::Build { run: run.uuid() },
        Setback::Review(run) => feed::Setback::Review { run: run.uuid() },
        Setback::RequiredChecks(run) => feed::Setback::RequiredChecks { run: run.uuid() },
        Setback::Map(run) => feed::Setback::Map { run: run.uuid() },
        Setback::HiddenChecks => feed::Setback::HiddenChecks,
        Setback::LiveCheck => feed::Setback::LiveCheck,
        Setback::Conflict => feed::Setback::Conflict,
        Setback::SameMap => feed::Setback::SameMap,
        Setback::Refused(version) => feed::Setback::Refused {
            version: version.as_str().to_owned(),
        },
    }
}

pub(crate) const fn run_job(job: &Job) -> runs_wire::Job {
    match job {
        Job::Plan => runs_wire::Job::Plan,
        Job::WriteChecks { .. } => runs_wire::Job::WriteChecks,
        Job::TryChecks { .. } => runs_wire::Job::TryChecks,
        Job::Build { .. } => runs_wire::Job::Build,
        Job::Check { .. } => runs_wire::Job::Check,
        Job::Compare { .. } => runs_wire::Job::Compare,
        Job::Review { .. } => runs_wire::Job::Review,
        Job::Combine { .. } => runs_wire::Job::Combine,
        Job::Land(_) => runs_wire::Job::Land,
        Job::LiveCheck => runs_wire::Job::LiveCheck,
    }
}

pub(crate) const fn run_role(role: Role) -> runs_wire::Role {
    match role {
        Role::Planner => runs_wire::Role::Planner,
        Role::Checker => runs_wire::Role::Checker,
        Role::Builder => runs_wire::Role::Builder,
        Role::Reviewer => runs_wire::Role::Reviewer,
    }
}

pub(crate) fn run_agent(role: Role, agent: Agent) -> runs_wire::Agent {
    runs_wire::Agent {
        role: run_role(role),
        harness: agent.harness,
        provider: agent.provider,
        model: agent.model,
        effort: agent.effort,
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
        Cause::BrokeOff => runs_wire::Cause::BrokeOff,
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
        .map(|(repo, commit)| repo_commit(repo, commit))
        .collect()
}

pub(crate) fn repo_commit(repo: &Repo, commit: &CommitHash) -> RepoCommit {
    RepoCommit {
        repo: repo_name(repo),
        commit: commit_hash(commit),
    }
}

/// `titles` are those of the parts, in the same order.
pub(crate) fn differences(
    change: &Change,
    titles: impl IntoIterator<Item = Option<String>>,
) -> Vec<PartDifference> {
    let parts = change.differences().into_iter().zip(titles);
    parts
        .map(|(difference, title)| part_difference(&difference, title))
        .collect()
}

pub(crate) fn last_build(built: &Built<'_>) -> LastBuild {
    LastBuild {
        run: built.run.id.uuid(),
        number: built.number,
    }
}

pub(crate) fn part_difference(difference: &Difference, title: Option<String>) -> PartDifference {
    PartDifference {
        repo: repo_name(&difference.repo),
        base: commit_hash(&difference.base),
        head: commit_hash(&difference.head),
        title,
    }
}

fn repo_name(repo: &Repo) -> RepoName {
    RepoName(repo.as_str().to_owned())
}

pub(crate) fn commit_hash(commit: &CommitHash) -> WireCommit {
    WireCommit(commit.as_str().to_owned())
}

pub(crate) fn parts(code: &[BuiltPart]) -> Result<Vec<Part>, InvalidCommits> {
    code.iter()
        .map(|BuiltPart { repo, commit, .. }| {
            Ok(Part {
                repo: Repo::parse(&repo.0)?,
                commit: CommitHash::parse(&commit.0)?,
            })
        })
        .collect()
}
