//! Everything that changes is written here together with what happened.

mod store;

use std::fmt;

use kernel::{
    actors::{By, Caller},
    ids::{DecisionId, IssueId, PersonId, RunId},
    products::ProductName,
    rights::{Denied, Level, Permission, Way},
};
use serde::Serialize;
use serde_json::Value;
use sqlx::{PgConnection, PgPool, Postgres, Transaction};
use thiserror::Error;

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

/// Writes that belong together. To write several subjects at once, pass
/// [`Self::connection`] to the store of each.
///
/// Only [`Recorded`] can be saved, and only a change that was allowed can be recorded. A
/// change that is dropped writes nothing.
///
/// ```no_run
/// # use kernel::{actors::Caller, products::ProductName, rights::Permission};
/// # use server::history::{AllowError, Change, Entry, Recorded, Target};
/// # async fn change(pool: &sqlx::PgPool, caller: Caller, product: &ProductName, entry: Entry)
/// # -> Result<Recorded, AllowError> {
/// let change = Change::begin(pool, caller).await?;
/// let change = change.allow(Permission::WriteIssue, Target::product(product)).await?;
/// # Ok(
/// change.record(entry)
/// # )
/// # }
/// ```
///
/// Without `allow`, it does not compile:
///
/// ```compile_fail,E0599
/// # use kernel::{actors::Caller, products::ProductName, rights::Permission};
/// # use server::history::{AllowError, Change, Entry, Recorded, Target};
/// # async fn change(pool: &sqlx::PgPool, caller: Caller, product: &ProductName, entry: Entry)
/// # -> Result<Recorded, AllowError> {
/// let change = Change::begin(pool, caller).await?;
/// # Ok(
/// change.record(entry)
/// # )
/// # }
/// ```
#[derive(Debug)]
pub struct Change<S> {
    transaction: Transaction<'static, Postgres>,
    state: S,
}

/// Nobody has checked yet whether the caller may do this.
#[derive(Debug)]
pub struct Open {
    caller: Caller,
}

#[derive(Debug)]
pub struct Allowed {
    by: By,
    access: Access,
    issue: Option<IssueId>,
}

/// Core follows the kernel, so it asks for no right.
#[derive(Debug)]
pub struct Core;

/// What the rights of a caller in one product depend on.
#[derive(Clone, Copy, Debug)]
struct Access {
    way: Way,
    person: PersonId,
    level: Option<Level>,
}

#[derive(Clone, Copy, Debug)]
pub struct Target<'a> {
    pub product: &'a ProductName,
    pub issue: Option<IssueId>,
}

#[derive(Debug, Error)]
pub enum AllowError {
    #[error(transparent)]
    Denied(#[from] Denied),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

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

impl<'a> Target<'a> {
    #[must_use]
    pub const fn product(product: &'a ProductName) -> Self {
        Self {
            product,
            issue: None,
        }
    }

    #[must_use]
    pub const fn issue(product: &'a ProductName, issue: IssueId) -> Self {
        Self {
            product,
            issue: Some(issue),
        }
    }
}

impl AllowError {
    /// Answers with `hidden`, as for an object that does not exist, when the caller must not
    /// see it.
    pub(crate) fn or_hidden<E: From<Denied> + From<sqlx::Error>>(self, hidden: E) -> E {
        match self {
            Self::Denied(Denied::Hidden) => hidden,
            Self::Denied(Denied::Refused) => Denied::Refused.into(),
            Self::Database(error) => error.into(),
        }
    }
}

impl<S> Change<S> {
    pub fn connection(&mut self) -> &mut PgConnection {
        &mut self.transaction
    }

    fn recorded(self, by: By) -> Recorded {
        Recorded {
            transaction: self.transaction,
            by,
            history: Vec::new(),
        }
    }
}

impl Change<Open> {
    /// # Errors
    ///
    /// Returns an error when the database fails.
    pub async fn begin(pool: &PgPool, caller: Caller) -> sqlx::Result<Self> {
        Ok(Self {
            transaction: pool.begin().await?,
            state: Open { caller },
        })
    }

    /// Lock what the change is about first. Then a right that was removed while the change
    /// waited does not count, and from here on nobody can remove it before the change ends.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not do this.
    pub async fn allow(
        mut self,
        permission: Permission,
        target: Target<'_>,
    ) -> Result<Change<Allowed>, AllowError> {
        let caller = self.state.caller;
        let access = store::access(&mut self.transaction, caller, target.product)
            .await?
            .ok_or(Denied::Hidden)?;
        let allowed = Allowed {
            by: caller.into(),
            access,
            issue: target.issue,
        };
        allowed.check(permission)?;
        Ok(Change {
            transaction: self.transaction,
            state: allowed,
        })
    }
}

impl Allowed {
    fn check(&self, permission: Permission) -> Result<(), Denied> {
        permission.check(self.access.way, self.access.level, self.issue)
    }
}

impl Change<Allowed> {
    /// Asks for one more right on the same target.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller does not have it.
    pub fn require(&self, permission: Permission) -> Result<(), Denied> {
        self.state.check(permission)
    }

    /// The person who asks, or for whom the run works.
    #[must_use]
    pub const fn person(&self) -> PersonId {
        self.state.access.person
    }

    /// Names this run in the history, also when `geo` sends its work.
    #[must_use]
    pub const fn in_run(mut self, run: RunId) -> Self {
        self.state.by = By::Run(run);
        self
    }

    #[must_use]
    pub fn record(self, entry: Entry) -> Recorded {
        let by = self.state.by;
        self.recorded(by).and(entry)
    }
}

impl Change<Core> {
    /// # Errors
    ///
    /// Returns an error when the database fails.
    pub async fn by_core(pool: &PgPool) -> sqlx::Result<Self> {
        Ok(Self {
            transaction: pool.begin().await?,
            state: Core,
        })
    }

    #[must_use]
    pub fn record(self, entry: Entry) -> Recorded {
        self.recorded(By::CORE).and(entry)
    }

    /// Saves an event of this source with what it led to.
    ///
    /// # Errors
    ///
    /// Returns an error when the event cannot be written as JSON.
    pub fn receive(self, source: &str, event: Event) -> sqlx::Result<Recorded> {
        let mut recorded = self.recorded(By::CORE);
        recorded.history.push(Row::received(source, event)?);
        Ok(recorded)
    }
}

impl Recorded {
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
        self.transaction.commit().await?;
        Ok(Saved::Now)
    }
}
