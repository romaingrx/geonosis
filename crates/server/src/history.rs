//! Everything that changes is written here together with what happened.

mod store;

use std::fmt;

use kernel::{
    actors::{By, Caller},
    authorization::{Action, Channel, Denied, Principal, Resource, authorize},
    ids::{DecisionId, PersonId, RunId},
    products::ProductName,
};
use serde::Serialize;
use serde_json::Value;
use sqlx::{PgConnection, PgPool, Postgres, Transaction};

use self::store::Row;
use crate::{
    authorization::{self, AuthorizeError},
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
/// Only [`Recorded`] can be saved, and only an authorized change can be recorded. A
/// change that is dropped writes nothing.
///
/// ```no_run
/// # use kernel::{actors::Caller, authorization::{Action, Resource}, products::ProductName};
/// # use server::{authorization::AuthorizeError, history::{Change, Entry, Recorded}};
/// # async fn change(pool: &sqlx::PgPool, caller: Caller, product: &ProductName, entry: Entry)
/// # -> Result<Recorded, AuthorizeError> {
/// let change = Change::begin(pool, caller).await?;
/// let change = change.authorize(Action::WriteIssue, Resource::product(product)).await?;
/// # Ok(
/// change.record(entry)
/// # )
/// # }
/// ```
///
/// Without `authorize`, it does not compile:
///
/// ```compile_fail,E0599
/// # use kernel::{actors::Caller, authorization::{Action, Resource}, products::ProductName};
/// # use server::{authorization::AuthorizeError, history::{Change, Entry, Recorded}};
/// # async fn change(pool: &sqlx::PgPool, caller: Caller, product: &ProductName, entry: Entry)
/// # -> Result<Recorded, AuthorizeError> {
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
pub struct Authorized {
    by: By,
    principal: Principal,
    channel: Channel,
    resource: Resource,
}

/// Core follows the kernel, so it needs no role.
#[derive(Debug)]
pub struct Core;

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

    /// Lock what the change is about first. Then a role that was taken away while the change
    /// waited does not count, and from here on nobody can take it away before the change ends.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not do this.
    pub async fn authorize(
        mut self,
        action: Action,
        resource: Resource,
    ) -> Result<Change<Authorized>, AuthorizeError> {
        let caller = self.state.caller;
        let (principal, channel) =
            authorization::identify(&mut self.transaction, caller, &resource.product).await?;
        let authorized = Authorized {
            by: caller.into(),
            principal,
            channel,
            resource,
        };
        authorized.check(action)?;
        Ok(Change {
            transaction: self.transaction,
            state: authorized,
        })
    }
}

impl Authorized {
    fn check(&self, action: Action) -> Result<(), Denied> {
        authorize(self.principal, self.channel, action, &self.resource)
    }
}

impl Change<Authorized> {
    /// Asks for one more action on the same resource.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not do it.
    pub fn require(&self, action: Action) -> Result<(), Denied> {
        self.state.check(action)
    }

    /// The person who asks, or for whom the run works.
    #[must_use]
    pub const fn person(&self) -> PersonId {
        self.state.principal.person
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
