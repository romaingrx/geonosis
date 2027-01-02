use api::signals::Signal;
use kernel::actors::By;
use sqlx::{Postgres, Transaction};

use super::{
    Entry,
    store::{self, Row},
};
use crate::{events::Event, signals};

#[derive(Debug)]
pub struct Recorded {
    transaction: Transaction<'static, Postgres>,
    by: By,
    history: Vec<Row>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Saved {
    Now,
    /// The outside event was saved before, so nothing was written.
    Before,
}

impl Recorded {
    /// Only a change can start one.
    pub(super) const fn new(transaction: Transaction<'static, Postgres>, by: By) -> Self {
        Self {
            transaction,
            by,
            history: Vec::new(),
        }
    }

    pub(super) fn received(mut self, source: &str, event: Event) -> sqlx::Result<Self> {
        self.history.push(Row::received(source, event)?);
        Ok(self)
    }

    /// Adds a fact about another subject of the same change.
    #[must_use]
    pub fn and(mut self, entry: Entry) -> Self {
        self.history.push(Row::new(self.by, entry));
        self
    }

    /// Writes the history last and one change at a time, so that its numbers follow
    /// the order of the commits. A reader who saw number 7 never misses a late 6.
    ///
    /// # Errors
    ///
    /// Returns an error when the database fails. Then nothing is written.
    pub async fn save(mut self) -> sqlx::Result<Saved> {
        store::lock(&mut *self.transaction).await?;
        for row in &self.history {
            if store::insert(&mut *self.transaction, row).await? == Saved::Before {
                self.transaction.rollback().await?;
                return Ok(Saved::Before);
            }
        }
        signals::send(&mut *self.transaction, &Signal::Saved).await?;
        self.transaction.commit().await?;
        Ok(Saved::Now)
    }
}
