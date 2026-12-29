//! Puts commits on top of others, as one commit in each repo.

use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Change, Combination, Commits, Repo},
    runs::{Outcome, Output},
    steps::Seen,
};

use super::{
    GitHub,
    api::{Commit, GitHubError, Merged, Repository},
    marks::{Mark, branch},
};
use crate::products::Product;

/// The folder of the product for published checks. Nobody approves these files, so they stay away
/// from its code and its workflows.
const CHECKS: &str = "checks";

/// What to put on top of one repo.
enum Patch<'a> {
    /// What came between two commits.
    Add(Ends<'a>),
    /// The same, backwards.
    TakeOut(Ends<'a>),
    /// What this commit changed in the repo of the checks.
    Publish {
        checks: &'a Repository,
        commit: &'a CommitHash,
    },
}

struct Ends<'a> {
    base: &'a CommitHash,
    head: &'a CommitHash,
}

/// None as long as a repo is missing, because only a second [`combine`] goes on with it.
pub(super) async fn look(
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
    product: &Product,
    run: RunId,
    combination: &Combination,
    base: &Commits,
) -> Result<(), GitHubError> {
    for (repo, onto) in base {
        let repository = github.repository(repo)?;
        if Mark::find(repository, run).await?.is_some() {
            continue;
        }
        let made = match patch(github, product, combination, base, repo)? {
            None => Some(onto.clone()),
            Some(Patch::Add(Ends { base: from, head })) => {
                let message = repository.commit(head).await?.message;
                pick(repository, run, (from, head), &message, onto).await?
            }
            Some(Patch::TakeOut(Ends { base: to, head })) => {
                let message = revert_message(&repository.commit(head).await?, head);
                pick(repository, run, (head, to), &message, onto).await?
            }
            Some(Patch::Publish { checks, commit }) => {
                publish(checks, commit, repository, onto).await?
            }
        };
        match made {
            Some(commit) => Mark::Combined.leave(repository, run, &commit).await?,
            None => return Mark::Conflict.leave(repository, run, onto).await,
        }
    }
    Ok(())
}

/// None for a repo that keeps its commit.
fn patch<'a>(
    github: &'a GitHub,
    product: &Product,
    combination: &'a Combination,
    base: &Commits,
    repo: &Repo,
) -> Result<Option<Patch<'a>>, GitHubError> {
    let ends = |change: &'a Change| {
        let ends = Ends {
            base: change.base.get(repo)?,
            head: change.head.get(repo)?,
        };
        (ends.base != ends.head).then_some(ends)
    };
    Ok(match combination {
        Combination::Add(change) => ends(change).map(Patch::Add),
        Combination::TakeOut(change) => ends(change).map(Patch::TakeOut),
        Combination::Publish(commit) => {
            let first = product.repos.iter().find(|one| base.contains_key(*one));
            if first != Some(repo) {
                return Ok(None);
            }
            Some(Patch::Publish {
                checks: github.repository(&product.checks_repo)?,
                commit,
            })
        }
    })
}

/// Returns None when the difference does not fit.
async fn pick(
    repository: &Repository,
    run: RunId,
    (from, to): (&CommitHash, &CommitHash),
    message: &str,
    onto: &CommitHash,
) -> Result<Option<CommitHash>, GitHubError> {
    let files = repository.commit(to).await?.tree;
    // One commit with the whole difference and nothing else. So a merge compares with `from`,
    // whatever the history in between looks like.
    let difference = repository.create_commit(message, &files, &[from]).await?;
    // GitHub merges only into a branch.
    let branch = branch(run);
    repository.set_branch(&branch, onto).await?;
    let merged = repository.merge(&branch, &difference).await?;
    repository.delete_branch(&branch).await?;
    match merged {
        Merged::Fits(tree) => Ok(Some(
            repository.create_commit(message, &tree, &[onto]).await?,
        )),
        Merged::Conflict => Ok(None),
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

/// Copies the files that the commit added or changed. Returns None for a merge, because that can
/// bring in the hidden checks of other issues.
async fn publish(
    checks: &Repository,
    commit: &CommitHash,
    repository: &Repository,
    onto: &CommitHash,
) -> Result<Option<CommitHash>, GitHubError> {
    let published = checks.commit(commit).await?;
    let mut files = checks.files(&published.tree).await?;
    match published.parents.as_slice() {
        [] => {}
        [parent] => {
            let before = checks.files(&checks.commit(parent).await?.tree).await?;
            files.retain(|file| !before.contains(file));
        }
        [_, _, ..] => return Ok(None),
    }
    if files.is_empty() {
        return Ok(Some(onto.clone()));
    }
    let files = checks.copy(files, repository, CHECKS).await?;
    let tree = repository.commit(onto).await?.tree;
    let tree = repository.create_tree(&tree, &files).await?;
    let made = repository
        .create_commit(&published.message, &tree, &[onto])
        .await?;
    Ok(Some(made))
}
