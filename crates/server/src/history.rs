//! Everything that changes is written here together with what happened.

mod store;

use kernel::{actors::Actor, products::ProductName};
use serde::Serialize;
use sqlx::{PgConnection, PgPool, Postgres, Transaction};

use self::store::Row;
use crate::events::Event;

/// Something that happened, in the shape that the history keeps. It holds ids and
/// kinds, never text that came from outside.
///
/// Saved facts are never rewritten. When a shape changes, raise its version.
pub trait Fact: Serialize {
    const NAME: &'static str;
    const VERSION: i32;
}

/// A fact, with who caused it and which object it is about, such as `issue/12`.
#[derive(Clone, Debug)]
pub struct Entry<F> {
    pub actor: Actor,
    pub product: ProductName,
    pub subject: String,
    pub fact: F,
}

/// Writes that belong together. To write several subjects at once, pass
/// [`Self::connection`] to the store of each.
///
/// Only [`Recorded`] can be saved, so no write goes without its history. A change
/// that is dropped writes nothing.
#[derive(Debug)]
pub struct Change(Transaction<'static, Postgres>);

#[derive(Debug)]
pub struct Recorded {
    transaction: Transaction<'static, Postgres>,
    history: Vec<Row>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Saved {
    Now,
    /// The outside event was saved before, so nothing was written.
    Before,
}

/// For a write to a row that was read under a lock. When it changes nothing, the change
/// must not be saved.
pub(crate) const fn changed(is_changed: bool) -> sqlx::Result<()> {
    if is_changed {
        Ok(())
    } else {
        Err(sqlx::Error::RowNotFound)
    }
}

impl Change {
    /// # Errors
    ///
    /// Returns an error when the database fails.
    pub async fn begin(pool: &PgPool) -> sqlx::Result<Self> {
        pool.begin().await.map(Self)
    }

    pub fn connection(&mut self) -> &mut PgConnection {
        &mut self.0
    }

    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn record<F: Fact>(self, entry: Entry<F>) -> sqlx::Result<Recorded> {
        self.recorded().and(entry)
    }

    /// Saves an event of this source with what it led to.
    ///
    /// # Errors
    ///
    /// Returns an error when the event cannot be written as JSON.
    pub fn receive(self, source: &str, event: Event) -> sqlx::Result<Recorded> {
        let mut recorded = self.recorded();
        recorded.history.push(Row::received(source, event)?);
        Ok(recorded)
    }

    fn recorded(self) -> Recorded {
        Recorded {
            transaction: self.0,
            history: Vec::new(),
        }
    }
}

impl Recorded {
    /// Adds a fact about another subject of the same change.
    ///
    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn and<F: Fact>(mut self, entry: Entry<F>) -> sqlx::Result<Self> {
        self.history.push(Row::new(entry)?);
        Ok(self)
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
        self.transaction.commit().await?;
        Ok(Saved::Now)
    }
}
