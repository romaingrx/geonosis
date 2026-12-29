//! Turns the types of the kernel into those of the API and back, when several subjects
//! need them.

use std::collections::{BTreeMap, BTreeSet};

use api::{changes as changes_wire, commits::RepoCommit, issues as wire};
use kernel::{
    commits::{CommitHash, InvalidCommitHash},
    criteria::Covered,
    issues::IssueState,
    repos::{Commits, InvalidRepo, Repo},
};
use thiserror::Error;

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
