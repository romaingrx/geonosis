//! Everything that changes is written here together with what happened.

mod store;

use std::fmt;

use kernel::{
    actors::Actor,
    ids::{DecisionId, RunId},
    products::ProductName,
};
use serde::Serialize;
use serde_json::Value;
use sqlx::{PgConnection, PgPool, Postgres, Transaction};

use self::store::Row;
use crate::{
    columns::json,
    events::Event,
    keys::Key as _,
    numbers::{GoalNumber, IssueNumber},
};

/// Something that happened, in the shape that the history keeps. It holds ids and
/// kinds, never text that came from outside.
///
/// Saved facts are never rewritten. When a shape changes, raise its version.
pub trait Fact: Serialize {
    const NAME: &'static str;
    const VERSION: i32;
}

/// The object that a fact is about. The history keeps it as text, such as `issue/12`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Subject {
    Goal(GoalNumber),
    Issue(IssueNumber),
    Run(RunId),
    Decision(DecisionId),
}

/// A fact and what it is about. The [`Change`] knows who caused it.
#[derive(Clone, Debug)]
pub struct Entry {
    product: ProductName,
    subject: Subject,
    name: &'static str,
    version: i32,
    data: Value,
}

/// Writes of one actor that belong together. To write several subjects at once, pass
/// [`Self::connection`] to the store of each.
///
/// Only [`Recorded`] can be saved, so no write goes without its history. A change
/// that is dropped writes nothing.
#[derive(Debug)]
pub struct Change {
    transaction: Transaction<'static, Postgres>,
    actor: Actor,
}

#[derive(Debug)]
pub struct Recorded {
    transaction: Transaction<'static, Postgres>,
    actor: Actor,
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

impl fmt::Display for Subject {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Goal(number) => write!(f, "goal/{number}"),
            Self::Issue(number) => write!(f, "issue/{number}"),
            Self::Run(run) => write!(f, "run/{}", run.uuid()),
            Self::Decision(decision) => write!(f, "decision/{}", decision.uuid()),
        }
    }
}

impl Entry {
    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn new<F: Fact>(product: &ProductName, subject: Subject, fact: &F) -> sqlx::Result<Self> {
        Ok(Self {
            product: product.clone(),
            subject,
            name: F::NAME,
            version: F::VERSION,
            data: json(fact)?,
        })
    }
}

impl Change {
    /// # Errors
    ///
    /// Returns an error when the database fails.
    pub async fn begin(pool: &PgPool, actor: Actor) -> sqlx::Result<Self> {
        let transaction = pool.begin().await?;
        Ok(Self { transaction, actor })
    }

    pub fn connection(&mut self) -> &mut PgConnection {
        &mut self.transaction
    }

    #[must_use]
    pub fn record(self, entry: Entry) -> Recorded {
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
            transaction: self.transaction,
            actor: self.actor,
            history: Vec::new(),
        }
    }
}

impl Recorded {
    /// Adds a fact about another subject of the same change.
    #[must_use]
    pub fn and(mut self, entry: Entry) -> Self {
        self.history.push(Row::new(&self.actor, entry));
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
        self.transaction.commit().await?;
        Ok(Saved::Now)
    }
}
