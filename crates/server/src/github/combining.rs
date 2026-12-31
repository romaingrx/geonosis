//! Puts commits on top of others, as one commit in each repo.

use std::collections::BTreeMap;

use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Commits, Repo},
    runs::{Outcome, Output},
    steps::Seen,
};

use super::{
    GitHub,
    api::{Commit, GitHubError, Merged, Repository},
    marks::{Mark, run_branch},
};
use crate::reconciler::{Difference, Edit};

/// What became of the commits of one repo.
enum Combined {
    Commit(CommitHash),
    Impossible,
}

/// None as long as a repo is missing, because only a second [`combine`] goes on with it.
pub(super) async fn seen(
    github: &GitHub,
    run: RunId,
    base: &Commits,
) -> Result<Option<Seen>, GitHubError> {
    let mut head = Commits::new();
    for repo in base.keys() {
        match Mark::find(github.repository(repo)?, run).await? {
            Some((Mark::Combined, commit)) => {
                head.insert(repo.clone(), commit);
            }
            Some((Mark::Conflict, _)) => return Ok(Some(Seen::Finished(Outcome::Failed))),
            Some((Mark::Landing, _)) | None => return Ok(None),
        }
    }
    Ok(Some(Seen::Finished(Outcome::Passed(Output::Built(head)))))
}

/// Goes from repo to repo, and leaves out what an earlier call finished.
pub(super) async fn combine(
    github: &GitHub,
    run: RunId,
    edits: &BTreeMap<Repo, Edit>,
    base: &Commits,
) -> Result<(), GitHubError> {
    for (repo, onto) in base {
        let repository = github.repository(repo)?;
        if Mark::find(repository, run).await?.is_some() {
            continue;
        }
        let combined = match edits.get(repo) {
            Some(Edit::Apply(Difference { base: from, head })) => {
                let message = repository.commit(head).await?.message;
                apply_difference(repository, run, (from, head), &message, onto).await?
            }
            Some(Edit::Revert(Difference { base: from, head })) => {
                let message = revert_message(&repository.commit(head).await?, head);
                apply_difference(repository, run, (head, from), &message, onto).await?
            }
            Some(Edit::CopyFiles {
                source,
                commit,
                folder,
            }) => {
                let source = github.repository(source)?;
                copy_files(source, commit, repository, folder, onto).await?
            }
            None => Combined::Commit(onto.clone()),
        };
        match combined {
            Combined::Commit(commit) => Mark::Combined.leave(repository, run, &commit).await?,
            Combined::Impossible => return Mark::Conflict.leave(repository, run, onto).await,
        }
    }
    Ok(())
}

/// Puts what changed between two commits on top of a third one.
async fn apply_difference(
    repository: &Repository,
    run: RunId,
    (from, to): (&CommitHash, &CommitHash),
    message: &str,
    onto: &CommitHash,
) -> Result<Combined, GitHubError> {
    let files = repository.commit(to).await?.tree;
    // One commit with the whole difference and nothing else. So a merge compares with `from`,
    // whatever the history in between looks like.
    let difference = repository.create_commit(message, &files, &[from]).await?;
    // GitHub merges only into a branch.
    let branch = run_branch(run);
    repository.set_branch(&branch, onto).await?;
    let merged = repository.merge(&branch, &difference).await?;
    repository.delete_branch(&branch).await?;
    match merged {
        Merged::Fits(tree) => Ok(Combined::Commit(
            repository.create_commit(message, &tree, &[onto]).await?,
        )),
        Merged::Conflict => Ok(Combined::Impossible),
    }
}

/// In the words of `git revert`.
fn revert_message(reverted: &Commit, hash: &CommitHash) -> String {
    format!(
        "Revert \"{}\"\n\nThis reverts commit {}.\n",
        reverted.subject(),
        hash.as_str()
    )
}

async fn copy_files(
    source: &Repository,
    commit: &CommitHash,
    repository: &Repository,
    folder: &str,
    onto: &CommitHash,
) -> Result<Combined, GitHubError> {
    let copied = source.commit(commit).await?;
    let mut files = source.files(&copied.tree).await?;
    match copied.parents.as_slice() {
        [] => {}
        [parent] => {
            let before = source.files(&source.commit(parent).await?.tree).await?;
            files.retain(|file| !before.contains(file));
        }
        [_, _, ..] => return Ok(Combined::Impossible),
    }
    if files.is_empty() {
        return Ok(Combined::Commit(onto.clone()));
    }
    let files = source.copy_files(files, repository, folder).await?;
    let tree = repository.commit(onto).await?.tree;
    let tree = repository.create_tree(&tree, &files).await?;
    let made = repository
        .create_commit(&copied.message, &tree, &[onto])
        .await?;
    Ok(Combined::Commit(made))
}
