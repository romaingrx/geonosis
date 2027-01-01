//! Makes one commit for each part of a build.

use std::collections::BTreeMap;

use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Difference, Repo},
};

use super::{
    GitHub,
    api::{CommitWords, GitHubError},
    marks::{Mark, PartNumber},
};

impl GitHub {
    /// The commits that earlier calls made for this run, with the number of all parts, by the
    /// number of the part.
    pub(crate) async fn made(
        &self,
        run: RunId,
        repos: impl IntoIterator<Item = &Repo>,
    ) -> Result<BTreeMap<usize, (usize, CommitHash)>, GitHubError> {
        let mut made = BTreeMap::new();
        for repo in repos {
            for (mark, commit) in Mark::all(self.repository(repo)?, run).await? {
                if let Mark::Made(PartNumber { number, total }) = mark {
                    made.insert(number, (total, commit));
                }
            }
        }
        Ok(made)
    }

    pub(crate) async fn squash(
        &self,
        run: RunId,
        number: PartNumber,
        part: &Difference,
        words: &CommitWords,
        parent: &CommitHash,
    ) -> Result<CommitHash, GitHubError> {
        let repository = self.repository(&part.repo)?;
        let tree = repository.commit(&part.head).await?.tree;
        let made = repository.create_commit(words, &tree, &[parent]).await?;
        Mark::Made(number).leave(repository, run, &made).await?;
        Ok(made)
    }

    /// Whether an earlier [`Self::squash`] made this commit from the same part.
    pub(crate) async fn is_squashed(
        &self,
        made: &CommitHash,
        part: &Difference,
        words: &CommitWords,
        parent: &CommitHash,
    ) -> Result<bool, GitHubError> {
        let repository = self.repository(&part.repo)?;
        let made = repository.commit(made).await?;
        // GitHub can leave out the end of the last line.
        Ok(made.words.message.trim_end() == words.message.trim_end()
            && made.parents == [parent.clone()]
            && made.tree == repository.commit(&part.head).await?.tree)
    }
}
