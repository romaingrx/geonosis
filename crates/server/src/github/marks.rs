use kernel::{commits::CommitHash, ids::RunId};

use super::api::{GitHubError, Repository};
use crate::keys::Key as _;

/// Something that happened to a run in one repo. It is a git ref outside of the branches, so
/// people do not see it, and nothing that tidies up branches deletes it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Mark {
    /// At the commit that was made for this part.
    Made(Place),
    /// The commits cannot be combined.
    Conflict,
    /// At the commit that may land from now on.
    Landing,
}

/// The number of a part, from 1, and how many parts there are in all repos.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Place {
    pub(crate) number: usize,
    pub(crate) total: usize,
}

impl Mark {
    fn name(self) -> String {
        match self {
            Self::Made(Place { number, total }) => format!("made/{number}-of-{total}"),
            Self::Conflict => "conflict".to_owned(),
            Self::Landing => "landing".to_owned(),
        }
    }

    fn parse(name: &str) -> Option<Self> {
        match name {
            "conflict" => Some(Self::Conflict),
            "landing" => Some(Self::Landing),
            made => {
                let (number, total) = made.strip_prefix("made/")?.split_once("-of-")?;
                Some(Self::Made(Place {
                    number: number.parse().ok()?,
                    total: total.parse().ok()?,
                }))
            }
        }
    }

    pub(super) async fn all(
        repository: &Repository,
        run: RunId,
    ) -> Result<Vec<(Self, CommitHash)>, GitHubError> {
        let folder = format!("{}/", run_folder(run));
        let refs = repository.refs_starting_with(&folder).await?;
        let marks = refs.into_iter().filter_map(|(name, commit)| {
            let name = name.strip_prefix("refs/")?.strip_prefix(&folder)?;
            Some((Self::parse(name)?, commit))
        });
        Ok(marks.collect())
    }

    pub(super) async fn leave(
        self,
        repository: &Repository,
        run: RunId,
        commit: &CommitHash,
    ) -> Result<(), GitHubError> {
        let name = format!("refs/{}/{}", run_folder(run), self.name());
        repository.create_ref(&name, commit).await
    }
}

/// The branch that a run needs on its way.
pub(super) fn run_branch(run: RunId) -> String {
    run_folder(run)
}

fn run_folder(run: RunId) -> String {
    format!("geonosis/{}", run.uuid())
}
