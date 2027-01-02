//! The code of a build, while the agent changes it.

mod routes;

use std::io;

use api::code::{CodePart, CodePiece, LiveCodePage};
use kernel::{
    ids::RunId,
    runs::{Job, Run},
};
use thiserror::Error;

pub(crate) use self::routes::{PeopleContract, people_routes};
use super::{Runs, conversation::ConversationError};
use crate::{
    journal::{Extent, Journal, JournalError, Lines, ReadError},
    pages::Slice,
};

#[derive(Debug, Error)]
pub(crate) enum CodeError {
    #[error(transparent)]
    Run(#[from] ConversationError),
    #[error("only a build changes code")]
    NoBuild,
    #[error(transparent)]
    Unread(#[from] ReadError),
    #[error("core cannot read what it kept: {0}")]
    Broken(#[from] serde_json::Error),
    #[error("cannot read the files of core: {0}")]
    Failed(#[from] io::Error),
}

#[derive(Debug, Error)]
pub(super) enum AddCodeError {
    #[error("only a build sends its code")]
    NoBuild,
    #[error(transparent)]
    Unkept(#[from] JournalError),
}

/// Keeps what `geo` saw, and returns where the next part starts.
pub(super) async fn add(
    run: &Run,
    journal: &Journal,
    part: &CodePart,
) -> Result<u64, AddCodeError> {
    if !is_build(run) {
        return Err(AddCodeError::NoBuild);
    }
    Ok(journal.append(run.id, part.position, &part.pieces).await?)
}

impl Runs {
    /// A build of which core has nothing yet has an empty page.
    async fn code(
        &self,
        id: RunId,
        journal: &Journal,
        slice: &Slice<u64>,
    ) -> Result<LiveCodePage, CodeError> {
        let run = self.may_read(id).await?;
        if !is_build(&run) {
            return Err(CodeError::NoBuild);
        }
        // Before the lines, so that they are at least as new.
        let extent = journal.extent(id).await?;
        let Lines { items, next } = match journal.read(id, slice).await {
            Err(ReadError::Missing) if slice.after.is_none() => Lines {
                items: Vec::new(),
                next: 0,
            },
            lines => lines?,
        };
        let pieces = items.iter().map(|line| serde_json::from_slice(line));
        Ok(LiveCodePage {
            items: pieces.collect::<Result<Vec<CodePiece>, _>>()?,
            next: next.to_string(),
            is_current: extent.is_some_and(|extent| is_current(extent, run.is_open())),
        })
    }
}

const fn is_build(run: &Run) -> bool {
    matches!(run.job, Job::Build { .. })
}

fn is_current(extent: Extent, is_open: bool) -> bool {
    let silence = extent.heard_at.elapsed().unwrap_or_default();
    extent.is_complete || (is_open && silence < CodePart::SILENCE)
}
