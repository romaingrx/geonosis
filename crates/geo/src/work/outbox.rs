//! Brings pieces to core in order, and each one once.

use std::{collections::VecDeque, time::Duration};

use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use crate::core::{Core, CoreError, Part};

/// How long core may keep the result waiting for the last pieces.
const LAST_PARTS: Duration = Duration::from_mins(1);

/// Of the JSON. It stays below what core reads of one request.
const PART_BYTES: usize = 1024 * 1024;

#[derive(Debug, Error)]
pub(super) enum Unsent {
    #[error(transparent)]
    Core(#[from] CoreError),
    #[error("a piece is no JSON")]
    Json(#[from] serde_json::Error),
    #[error("a piece is larger than a part")]
    Large,
}

impl Unsent {
    pub(super) const fn can_go_away(&self) -> bool {
        match self {
            Self::Core(error) => error.can_go_away(),
            Self::Json(_) | Self::Large => false,
        }
    }
}

pub(super) struct Outbox<'a, P: Part> {
    core: &'a Core,
    /// What core did not confirm yet.
    waiting: VecDeque<P::Piece>,
    position: u64,
}

impl<'a, P: Part> Outbox<'a, P> {
    pub(super) const fn new(core: &'a Core) -> Self {
        Self {
            core,
            waiting: VecDeque::new(),
            position: 0,
        }
    }

    /// Core confirmed nothing until now.
    pub(super) const fn is_untouched(&self) -> bool {
        self.position == 0
    }

    pub(super) fn has_waiting(&self) -> bool {
        self.waiting.front().is_some()
    }

    pub(super) fn add(&mut self, pieces: impl IntoIterator<Item = P::Piece>) {
        self.waiting.extend(pieces);
    }

    /// Dropping the future loses nothing.
    pub(super) async fn send(&mut self) -> Result<(), Unsent> {
        while !self.waiting.is_empty() {
            let pieces = self.next_pieces()?;
            let sent = pieces.len();
            self.keep(pieces).await?;
            self.waiting.drain(..sent);
        }
        Ok(())
    }

    /// Tells core that there is nothing new.
    pub(super) async fn send_nothing(&mut self) -> Result<(), Unsent> {
        self.keep(Vec::new()).await
    }

    async fn keep(&mut self, pieces: Vec<P::Piece>) -> Result<(), Unsent> {
        let part = P::new(self.position, pieces);
        // When this answer gets lost, the next part starts at the same place again.
        self.position = self.core.keep(&part).await?.next;
        Ok(())
    }

    fn next_pieces(&self) -> Result<Vec<P::Piece>, Unsent> {
        let mut pieces = Vec::new();
        let mut room = PART_BYTES;
        for piece in &self.waiting {
            let bytes = serde_json::to_vec(piece)?.len();
            let Some(rest) = room.checked_sub(bytes) else {
                break;
            };
            room = rest;
            pieces.push(piece.clone());
        }
        if pieces.is_empty() {
            return Err(Unsent::Large);
        }
        Ok(pieces)
    }
}

/// `left` is the time of the run.
pub(super) async fn in_time<T, E: From<Elapsed>>(
    left: Duration,
    last: impl Future<Output = Result<T, E>>,
) -> Result<T, E> {
    let limit = left.div_f32(2.0).min(LAST_PARTS);
    timeout(limit, last).await?
}
