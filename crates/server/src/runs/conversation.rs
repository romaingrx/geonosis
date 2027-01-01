//! Who may read what an agent said.

mod routes;

use api::runs::{ConversationPiece, ConversationState, RunConversation};
use kernel::{authorization::Denied, ids::RunId};
use thiserror::Error;

pub(crate) use self::routes::{PeopleContract, people_routes};
use super::{Runs, store};
use crate::{
    conversations::{self, Conversations, Extent, Placed},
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
    ) -> Result<Vec<Placed>, ConversationError> {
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
pub(super) fn summary(extent: Option<Extent>, is_shown: bool) -> RunConversation {
    let state = match extent {
        None => ConversationState::Missing,
        Some(_) if !is_shown => ConversationState::Hidden,
        Some(extent) if extent.is_complete => ConversationState::Complete,
        Some(_) => ConversationState::Incomplete,
    };
    RunConversation {
        state,
        bytes: extent.map_or(0, |extent| extent.bytes),
    }
}

impl From<Placed> for ConversationPiece {
    fn from(placed: Placed) -> Self {
        placed.piece
    }
}
