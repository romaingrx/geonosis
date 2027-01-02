//! The code that a person reads before they let it land.

use std::time::Duration;

use api::code::{ChangedCode, LastBuild, PartCode};
use futures_util::{StreamExt as _, TryStreamExt as _, stream};
use kernel::{
    commits::CommitHash,
    ids::DecisionId,
    repos::Difference,
    runs::{as_landed, build_of},
};
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{Issues, service::IssueError, store};
use crate::{
    decisions,
    github::{CALLS_AT_ONCE, GitHub, GitHubError},
    numbers::IssueNumber,
    runs, wire,
};

/// Shorter than the limit of the request, so that the caller learns who did not answer.
pub(super) const LIMIT: Duration = Duration::from_secs(8);

#[derive(Debug, Error)]
pub(crate) enum CodeError {
    #[error(transparent)]
    Issue(#[from] IssueError),
    #[error("this issue has no such question about a merge")]
    NoMerge,
    #[error("this change has no such file")]
    NoFile,
    #[error("the code cannot be read: {0}")]
    GitHub(#[from] GitHubError),
    #[error("the code host gave no answer in time")]
    Late(#[from] Elapsed),
}

/// The code that a question about a merge covers.
pub(super) struct Merge {
    /// Each part as it landed, or as it was built, with its title.
    pub(super) parts: Vec<(Difference, Option<String>)>,
    /// The commits of the parts as they were built.
    pub(super) built: Vec<CommitHash>,
    build: LastBuild,
}

impl From<sqlx::Error> for CodeError {
    fn from(error: sqlx::Error) -> Self {
        Self::Issue(error.into())
    }
}

impl Issues {
    /// The question names the commits, so nobody can ask for others.
    pub(crate) async fn code(
        &self,
        number: IssueNumber,
        merge: DecisionId,
        github: &GitHub,
    ) -> Result<ChangedCode, CodeError> {
        let Merge { parts, build, .. } = self.merge(number, merge).await?;
        let calls: Vec<_> = parts.iter().map(|(part, _)| github.files(part)).collect();
        let reading = stream::iter(calls).buffered(CALLS_AT_ONCE);
        let found = timeout(LIMIT, reading.try_collect::<Vec<_>>()).await??;
        let parts = parts.into_iter().zip(found);
        let parts = parts.map(|((part, title), read)| PartCode {
            difference: wire::part_difference(&part, title),
            files: read.files,
            is_whole: read.is_whole,
        });
        Ok(ChangedCode {
            build,
            parts: parts.collect(),
        })
    }

    pub(super) async fn merge(
        &self,
        number: IssueNumber,
        merge: DecisionId,
    ) -> Result<Merge, CodeError> {
        let reader = self.0.reader().map_err(IssueError::from)?;
        let mut db = self.0.snapshot().await?;
        let issue = store::find(&mut *db, reader, number)
            .await?
            .ok_or(IssueError::NotFound(number))?;
        let version = decisions::merge_version(&mut *db, issue.id, merge).await?;
        let version = version.ok_or(CodeError::NoMerge)?;
        let runs = runs::of_issue(&mut *db, issue.id).await?;
        let built = build_of(&runs, &version).ok_or(CodeError::NoMerge)?;
        let titles = runs::titles_of_build(&mut *db, built.run.id).await?;
        let parts = as_landed(&runs, &built);
        Ok(Merge {
            parts: parts.into_iter().zip(titles).collect(),
            build: wire::last_build(&built),
            built: built
                .change
                .parts
                .into_iter()
                .map(|part| part.commit)
                .collect(),
        })
    }
}
