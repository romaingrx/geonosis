//! The code that a person reads before they let it land.

use std::time::Duration;

use api::code::{ChangedCode, PartCode};
use futures_util::{StreamExt as _, TryStreamExt as _, stream};
use kernel::{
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
const LIMIT: Duration = Duration::from_secs(8);

#[derive(Debug, Error)]
pub(crate) enum CodeError {
    #[error(transparent)]
    Issue(#[from] IssueError),
    #[error("this issue has no such question about a merge")]
    NoMerge,
    #[error("the code cannot be read: {0}")]
    GitHub(#[from] GitHubError),
    #[error("the code host gave no answer in time")]
    Late(#[from] Elapsed),
}

impl Issues {
    /// The question names the commits, so nobody can ask for others.
    pub(crate) async fn code(
        &self,
        number: IssueNumber,
        merge: DecisionId,
        github: &GitHub,
    ) -> Result<ChangedCode, CodeError> {
        let parts = self.parts(number, merge).await?;
        let parts = parts.ok_or(CodeError::NoMerge)?;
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
            parts: parts.collect(),
        })
    }

    /// Each part with its title. None when the question is not about a merge of this issue.
    async fn parts(
        &self,
        number: IssueNumber,
        merge: DecisionId,
    ) -> Result<Option<Vec<(Difference, Option<String>)>>, IssueError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let issue = store::find(&mut *db, reader, number)
            .await?
            .ok_or(IssueError::NotFound(number))?;
        let Some(version) = decisions::merge_version(&mut *db, issue.id, merge).await? else {
            return Ok(None);
        };
        let runs = runs::of_issue(&mut *db, issue.id).await?;
        let Some((build, change)) = build_of(&runs, &version) else {
            return Ok(None);
        };
        let titles = runs::titles_of_build(&mut *db, build.id).await?;
        let parts = as_landed(&runs, build, &change);
        Ok(Some(parts.into_iter().zip(titles).collect()))
    }
}
