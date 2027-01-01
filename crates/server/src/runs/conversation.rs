//! Who may read what an agent said.

mod routes;

use api::runs::{ConversationPage, RunConversation};
use kernel::{authorization::Denied, ids::RunId};
use thiserror::Error;

pub(crate) use self::routes::{PeopleContract, people_routes};
use super::{Runs, store};
use crate::{
    conversations::{self, Conversations, Extent, Pieces},
    issues,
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
    #[error(transparent)]
    Unread(#[from] conversations::ReadError),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl Runs {
    pub(super) async fn conversation(
        &self,
        run: RunId,
        conversations: &Conversations,
        slice: &Slice<u64>,
    ) -> Result<Pieces, ConversationError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let found = store::find(&mut *db, run).await?;
        let state = issues::state_around(&mut *db, reader, run).await?;
        drop(db);
        let (found, state) = found.zip(state).ok_or(ConversationError::NoRun)?;
        if !state.shows_words_of(&found.job) {
            return Err(ConversationError::Hidden);
        }
        Ok(conversations.read(run, slice).await?)
    }
}

/// What a person sees of it next to the run.
pub(super) const fn summary(extent: Option<Extent>, is_shown: bool) -> RunConversation {
    let Some(Extent { bytes, is_complete }) = extent else {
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
