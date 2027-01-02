//! The conversations of agents, one file for each run. Nothing here deletes one.

mod atif;
mod claude_code;
mod harness;
mod records;

use std::{io, path::PathBuf};

use api::runs::{ConversationPiece, KeptPiece, RunConversation};
use kernel::ids::RunId;
use thiserror::Error;

use self::atif::Translations;
pub(crate) use self::{
    atif::{Cursor, Records, Writer},
    harness::Harness,
};
pub use crate::journal::Limits;
use crate::{
    journal::{Extent, Journal, JournalError, Lines, ReadError},
    pages::Slice,
};

const MOST_PATH_BYTES: usize = 1024;

#[derive(Clone, Debug)]
pub struct Conversations {
    journal: Journal,
    translations: Translations,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            of_run: RunConversation::MAX_BYTES,
            free_disk: 10_000_000_000,
        }
    }
}

#[derive(Debug, Error)]
pub(crate) enum AppendError {
    #[error("a text has at most {} bytes", ConversationPiece::MAX_TEXT_BYTES)]
    LongText,
    #[error("the path of a file has at most {MOST_PATH_BYTES} bytes")]
    LongPath,
    #[error(transparent)]
    Unkept(#[from] JournalError),
}

/// Some pieces, and where the next one starts.
#[derive(Debug)]
pub(crate) struct Pieces {
    pub(crate) items: Vec<KeptPiece>,
    pub(crate) next: u64,
}

impl Conversations {
    /// # Errors
    ///
    /// Returns an error when core cannot write there.
    pub fn open(folder: PathBuf, limits: Limits) -> io::Result<Self> {
        Ok(Self {
            journal: Journal::open(folder, "jsonl", limits)?,
            translations: Translations::default(),
        })
    }

    /// Where core keeps the code of the same runs.
    pub(crate) fn code(&self) -> Journal {
        self.journal.beside("code.jsonl")
    }

    pub(crate) async fn append(
        &self,
        run: RunId,
        position: u64,
        pieces: &[ConversationPiece],
    ) -> Result<u64, AppendError> {
        for piece in pieces {
            match piece {
                ConversationPiece::Text { text, .. }
                    if text.len() > ConversationPiece::MAX_TEXT_BYTES =>
                {
                    return Err(AppendError::LongText);
                }
                ConversationPiece::Text { file, .. } if file.as_str().len() > MOST_PATH_BYTES => {
                    return Err(AppendError::LongPath);
                }
                ConversationPiece::Text { .. } | ConversationPiece::End => {}
            }
        }
        Ok(self.journal.append(run, position, pieces).await?)
    }

    pub(crate) async fn read(&self, run: RunId, slice: &Slice<u64>) -> Result<Pieces, ReadError> {
        Ok(self.journal.read(run, slice).await?.into())
    }

    /// None when core has nothing of it.
    pub(crate) async fn extent(&self, run: RunId) -> io::Result<Option<Extent>> {
        self.journal.extent(run).await
    }
}

impl From<Lines> for Pieces {
    fn from(Lines { items, next }: Lines) -> Self {
        let piece = |line: &Vec<u8>| serde_json::from_slice(line).unwrap_or(KeptPiece::Broken);
        Self {
            items: items.iter().map(piece).collect(),
            next,
        }
    }
}
