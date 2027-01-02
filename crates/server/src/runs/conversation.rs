//! Who may read what an agent said.

mod routes;

use std::{fmt::Display, io};

use api::{
    atif::AtifPage,
    runs::{ConversationPage, RunConversation},
};
use kernel::{authorization::Denied, ids::RunId, runs::Run};
use thiserror::Error;

pub(crate) use self::routes::{PeopleContract, people_routes};
use super::{Runs, store};
use crate::{
    conversations::{Conversations, Cursor, Harness, Pieces, Records, Writer},
    issues,
    journal::{Extent, ReadError},
    keys::Key as _,
    pages::Slice,
};

#[derive(Debug, Error)]
pub(crate) enum ConversationError {
    #[error("this run does not exist")]
    NoRun,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("this conversation is hidden until the issue is closed")]
    Hidden,
    #[error("core cannot translate what the harness of this run writes")]
    UnknownHarness,
    #[error(transparent)]
    Unread(#[from] ReadError),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Debug, Error)]
pub(super) enum TranslationError {
    #[error(transparent)]
    Run(#[from] ConversationError),
    #[error("cannot translate a conversation: {0}")]
    Failed(#[from] io::Error),
}

impl Runs {
    pub(super) async fn conversation(
        &self,
        run: RunId,
        conversations: &Conversations,
        slice: &Slice<u64>,
    ) -> Result<Pieces, ConversationError> {
        self.may_read(run).await?;
        Ok(conversations.read(run, slice).await?)
    }

    pub(super) async fn atif(
        &self,
        run: RunId,
        conversations: &Conversations,
        slice: &Slice<Cursor>,
    ) -> Result<Records, ConversationError> {
        self.may_read(run).await?;
        let writer = self.writer(run).await?;
        Ok(conversations.read_atif(run, writer, slice).await?)
    }

    /// The raw lines are saved already, so a failure loses nothing.
    pub(super) async fn translate(
        &self,
        run: RunId,
        conversations: &Conversations,
    ) -> Result<(), TranslationError> {
        let writer = self.writer(run).await?;
        Ok(conversations.translate(run, writer).await?)
    }

    async fn writer(&self, run: RunId) -> Result<Writer, ConversationError> {
        let mut db = self.0.snapshot().await?;
        let (name, is_over) = store::harness(&mut *db, run)
            .await?
            .ok_or(ReadError::Missing)?;
        let harness = Harness::find(&name).ok_or(ConversationError::UnknownHarness)?;
        Ok(Writer { harness, is_over })
    }

    pub(super) async fn may_read(&self, run: RunId) -> Result<Run, ConversationError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let found = store::find(&mut *db, run).await?;
        let state = issues::state_around(&mut *db, reader, run).await?;
        drop(db);
        let (found, state) = found.zip(state).ok_or(ConversationError::NoRun)?;
        if !state.shows_words_of(&found.job) {
            return Err(ConversationError::Hidden);
        }
        Ok(found)
    }
}

#[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
pub(super) fn log_behind(run: RunId, error: &impl Display) {
    eprintln!("run {}: {error}", run.uuid());
}

/// What a person sees of it next to the run.
pub(super) const fn summary(extent: Option<Extent>, is_shown: bool) -> RunConversation {
    let Some(Extent {
        bytes, is_complete, ..
    }) = extent
    else {
        return RunConversation::Missing;
    };
    if !is_shown {
        RunConversation::Hidden { bytes }
    } else if is_complete {
        RunConversation::Complete { bytes }
    } else {
        RunConversation::Incomplete { bytes }
    }
}

impl From<Pieces> for ConversationPage {
    fn from(pieces: Pieces) -> Self {
        Self {
            items: pieces.items,
            next: pieces.next.to_string(),
        }
    }
}

impl From<Records> for AtifPage {
    fn from(records: Records) -> Self {
        Self {
            items: records.items,
            next: records.next.to_string(),
            is_current: records.behind.is_none(),
        }
    }
}
