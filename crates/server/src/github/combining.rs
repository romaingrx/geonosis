//! Puts commits on top of others, as one commit in each repo.

use std::collections::BTreeMap;

use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Commits, Difference, Edit, Repo},
    runs::{Outcome, Output},
    steps::Seen,
};

use super::{
    GitHub,
    api::{Commit, CommitWords, GitHubError, Merged, Repository},
    marks::{Mark, run_branch},
};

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
                let words = repository.commit(head).await?.words;
                apply_difference(repository, run, (from, head), &words, onto).await?
            }
            Some(Edit::Revert(Difference { base: from, head })) => {
                let words = reverting(repository.commit(head).await?, head);
                apply_difference(repository, run, (head, from), &words, onto).await?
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

impl GitHub {
    /// The run can ask again.
    pub(crate) async fn squash(
        &self,
        run: RunId,
        repo: &Repo,
        Difference { base, head }: &Difference,
        words: &CommitWords,
    ) -> Result<CommitHash, GitHubError> {
        if base == head {
            return Ok(head.clone());
        }
        let repository = self.repository(repo)?;
        let tree = repository.commit(head).await?.tree;
        if let Some((Mark::Combined, made)) = Mark::find(repository, run).await?
            && repository.commit(&made).await?.tree == tree
        {
            return Ok(made);
        }
        let made = repository.create_commit(words, &tree, &[base]).await?;
        Mark::Combined.leave(repository, run, &made).await?;
        Ok(made)
    }
}

/// Puts what changed between two commits on top of a third one.
async fn apply_difference(
    repository: &Repository,
    run: RunId,
    (from, to): (&CommitHash, &CommitHash),
    words: &CommitWords,
    onto: &CommitHash,
) -> Result<Combined, GitHubError> {
    let files = repository.commit(to).await?.tree;
    // One commit with the whole difference and nothing else. So a merge compares with `from`,
    // whatever the history in between looks like.
    let difference = repository.create_commit(words, &files, &[from]).await?;
    // GitHub merges only into a branch.
    let branch = run_branch(run);
    repository.set_branch(&branch, onto).await?;
    let merged = repository.merge(&branch, &difference).await?;
    repository.delete_branch(&branch).await?;
    match merged {
        Merged::Fits(tree) => Ok(Combined::Commit(
            repository.create_commit(words, &tree, &[onto]).await?,
        )),
        Merged::Conflict => Ok(Combined::Impossible),
    }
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
