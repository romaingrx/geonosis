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

/// What to put on top of one repo.
enum Patch<'a> {
    /// What came between two commits. To take a change out, it goes from its head to its base.
    Difference {
        from: &'a CommitHash,
        to: &'a CommitHash,
        is_revert: bool,
    },
    /// What this commit changed in the repo of the checks.
    Checks {
        repository: &'a Repository,
        commit: &'a CommitHash,
    },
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
            Some(Patch::Difference {
                from,
                to,
                is_revert,
            }) => pick(repository, run, (from, to), is_revert, onto).await?,
            Some(Patch::Checks {
                repository: checks,
                commit,
            }) => Some(publish(checks, commit, repository, onto).await?),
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
    let ends = |change: &'a Change| change.base.get(repo).zip(change.head.get(repo));
    Ok(match combination {
        Combination::Add(change) => ends(change).map(|(from, to)| Patch::Difference {
            from,
            to,
            is_revert: false,
        }),
        Combination::TakeOut(change) => ends(change).map(|(from, to)| Patch::Difference {
            from: to,
            to: from,
            is_revert: true,
        }),
        Combination::Publish(commit) => {
            let first = product.repos.iter().find(|one| base.contains_key(*one));
            if first != Some(repo) {
                return Ok(None);
            }
            Some(Patch::Checks {
                repository: github.repository(&product.checks_repo)?,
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
    is_revert: bool,
    onto: &CommitHash,
) -> Result<Option<CommitHash>, GitHubError> {
    let target = repository.commit(to).await?;
    let message = if is_revert {
        revert_message(&repository.commit(from).await?, from)
    } else {
        target.message
    };
    // One commit with the whole difference and nothing else. So a merge compares with `from`,
    // whatever the history in between looks like.
    let difference = repository
        .create_commit(&message, &target.tree, &[from])
        .await?;
    // GitHub merges only into a branch.
    let branch = branch(run);
    repository.set_branch(&branch, onto).await?;
    let merged = repository.merge(&branch, &difference).await?;
    repository.delete_branch(&branch).await?;
    match merged {
        Merged::Fits(tree) => Ok(Some(
            repository.create_commit(&message, &tree, &[onto]).await?,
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

/// Copies the files that the commit added or changed to the same paths.
async fn publish(
    checks: &Repository,
    commit: &CommitHash,
    repository: &Repository,
    onto: &CommitHash,
) -> Result<CommitHash, GitHubError> {
    let published = checks.commit(commit).await?;
    let mut files = checks.files(&published.tree).await?;
    if let Some(parent) = published.parents.first() {
        let before = checks.files(&checks.commit(parent).await?.tree).await?;
        files.retain(|file| !before.contains(file));
    }
    let files = checks.copy(files, repository).await?;
    let tree = repository.commit(onto).await?.tree;
    let tree = repository.create_tree(&tree, &files).await?;
    repository
        .create_commit(&published.message, &tree, &[onto])
        .await
}
