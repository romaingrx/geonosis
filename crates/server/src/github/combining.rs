//! Makes the parts of a change again on top of a newer main, or takes them out of it.

use std::collections::BTreeMap;

use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Commits, Difference, Edit, Part, Repo},
    runs::{Outcome, Output},
    steps::Seen,
};

use super::{
    GitHub,
    api::{Commit, CommitWords, GitHubError, Merged, Repository, Signature, TreeHash},
    marks::{Mark, PartNumber, merge_branch},
};

/// None as long as a part is missing, because only another [`combine`] goes on with it.
pub(super) async fn seen(
    github: &GitHub,
    run: RunId,
    base: &Commits,
) -> Result<Option<Seen>, GitHubError> {
    let mut made = BTreeMap::new();
    let mut wanted = None;
    for repo in base.keys() {
        for (mark, commit) in Mark::all(github.repository(repo)?, run).await? {
            match mark {
                Mark::Made(PartNumber { number, total }) => {
                    wanted = Some(total);
                    let repo = repo.clone();
                    made.insert(number, Part { repo, commit });
                }
                Mark::Conflict => return Ok(Some(Seen::Finished(Outcome::Failed))),
                Mark::Landing => {}
            }
        }
    }
    Ok((wanted == Some(made.len())).then(|| {
        let parts = made.into_values().collect();
        Seen::Finished(Outcome::Passed(Output::Built(parts)))
    }))
}

/// Goes from edit to edit, and leaves out what an earlier call finished.
pub(super) async fn combine(
    github: &GitHub,
    run: RunId,
    edits: &[Edit],
    base: &Commits,
) -> Result<(), GitHubError> {
    let mut made = github.made(run, base.keys()).await?;
    let mut main: BTreeMap<&Repo, CommitHash> = base
        .iter()
        .map(|(repo, commit)| (repo, commit.clone()))
        .collect();
    for (edit, number) in edits.iter().zip(1..) {
        let repo = &edit.difference().repo;
        let repository = github.repository(repo)?;
        let onto = main
            .get_mut(repo)
            .ok_or_else(|| GitHubError::NotConnected(repo.clone()))?;
        let commit = if let Some((_, commit)) = made.remove(&number) {
            commit
        } else {
            let Some(commit) =
                make_again(repository, &merge_branch(run, number), edit, onto).await?
            else {
                return Mark::Conflict.leave(repository, run, onto).await;
            };
            let total = edits.len();
            let mark = Mark::Made(PartNumber { number, total });
            mark.leave(repository, run, &commit).await?;
            commit
        };
        *onto = commit;
    }
    Ok(())
}

/// None when the edit does not fit.
async fn make_again(
    repository: &Repository,
    branch: &str,
    edit: &Edit,
    onto: &CommitHash,
) -> Result<Option<CommitHash>, GitHubError> {
    let Difference { base, head, .. } = edit.difference();
    let built = repository.commit(head).await?;
    let (from, to, words) = match edit {
        Edit::Apply(_) => (base, head, built.words),
        Edit::Revert(_) => (head, base, reverting(built, head)),
    };
    let merged = merge_difference(repository, branch, &words.author, (from, to), onto);
    let Some(tree) = merged.await? else {
        return Ok(None);
    };
    let commit = repository.create_commit(&words, &tree, &[onto]).await?;
    Ok(Some(commit))
}

/// The files of `onto` with what changed between two commits. None when it does not fit.
///
/// `from` can be missing in the history of `onto`, for example when the part before was made
/// again too. So both sides of the merge are new commits right on top of `from`, and git
/// compares with it, whatever the history looks like.
async fn merge_difference(
    repository: &Repository,
    branch: &str,
    author: &Signature,
    (from, to): (&CommitHash, &CommitHash),
    onto: &CommitHash,
) -> Result<Option<TreeHash>, GitHubError> {
    let side = async |name: &str, commit| {
        let tree = repository.commit(commit).await?.tree;
        // Two equal commits would have nothing to merge.
        let words = CommitWords {
            message: name.to_owned(),
            author: author.clone(),
        };
        repository.create_commit(&words, &tree, &[from]).await
    };
    let main = side("Main", onto).await?;
    let difference = side("Difference", to).await?;
    // GitHub merges only into a branch.
    repository.set_branch(branch, &main).await?;
    let merged = repository.merge(branch, &difference).await?;
    repository.delete_branch(branch).await?;
    Ok(match merged {
        Merged::Fits(tree) => Some(tree),
        Merged::Conflict => None,
    })
}

/// In the words of `git revert`.
fn reverting(reverted: Commit, hash: &CommitHash) -> CommitWords {
    CommitWords {
        message: format!(
            "Revert \"{}\"\n\nThis reverts commit {}.\n",
            reverted.subject(),
            hash.as_str()
        ),
        author: reverted.words.author,
    }
}
