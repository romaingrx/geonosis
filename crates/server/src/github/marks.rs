use kernel::{commits::CommitHash, ids::RunId};

use super::api::{GitHubError, Repository};
use crate::keys::Key as _;

/// Something that happened to a run in one repo. It is a git ref outside of the branches, so
/// people do not see it, and nothing that tidies up branches deletes it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Mark {
    /// At the commit that came out.
    Combined,
    /// The commits cannot be combined.
    Conflict,
    /// At the commit that may land from now on.
    Landing,
}

impl Mark {
    const ALL: [Self; 3] = [Self::Combined, Self::Conflict, Self::Landing];

    fn name(self, run: RunId) -> String {
        let word = match self {
            Self::Combined => "combined",
            Self::Conflict => "conflict",
            Self::Landing => "landing",
        };
        format!("refs/{}/{word}", run_folder(run))
    }

    /// The only mark of a run in this repo, because each run leaves one at most.
    pub(super) async fn find(
        repository: &Repository,
        run: RunId,
    ) -> Result<Option<(Self, CommitHash)>, GitHubError> {
        let refs = repository.refs_starting_with(&run_folder(run)).await?;
        Ok(refs.into_iter().find_map(|(name, commit)| {
            let mark = Self::ALL.into_iter().find(|mark| mark.name(run) == name)?;
            Some((mark, commit))
        }))
    }

    pub(super) async fn leave(
        self,
        repository: &Repository,
        run: RunId,
        commit: &CommitHash,
    ) -> Result<(), GitHubError> {
        repository.create_ref(&self.name(run), commit).await
    }
}

/// The branch that a run needs on its way.
pub(super) fn run_branch(run: RunId) -> String {
    run_folder(run)
}

fn run_folder(run: RunId) -> String {
    format!("geonosis/{}", run.uuid())
}
