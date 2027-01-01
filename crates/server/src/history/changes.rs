use kernel::{
    actors::{By, Caller},
    authorization::{Action, Denied, Principal, Resource, authorize},
    ids::{PersonId, RunId},
    products::ProductName,
};
use sqlx::{PgConnection, PgPool, Postgres, Transaction};

use super::{Entry, Recorded};
use crate::{
    authorization::{self, AuthorizeError},
    events::Event,
};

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
    resource: Resource,
}

/// Core follows the kernel, so it needs no role.
#[derive(Debug)]
pub struct Core;

/// For a write to a row that was read under a lock. When it changes nothing, the change
/// must not be saved.
pub(crate) const fn changed(is_changed: bool) -> sqlx::Result<()> {
    if is_changed {
        Ok(())
    } else {
        Err(sqlx::Error::RowNotFound)
    }
}

impl<S> Change<S> {
    pub fn connection(&mut self) -> &mut PgConnection {
        &mut self.transaction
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
        let principal =
            authorization::load_principal(&mut self.transaction, caller, &resource.product).await?;
        let authorized = Authorized {
            by: caller.into(),
            principal,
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
        authorize(self.principal, action, &self.resource)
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

    /// The person who asks, or for whom the app or the run works.
    #[must_use]
    pub const fn person(&self) -> PersonId {
        self.state.principal.person()
    }

    pub(crate) const fn product(&self) -> &ProductName {
        &self.state.resource.product
    }

    /// Names this run in the history, also when `geo` sends its work.
    #[must_use]
    pub const fn in_run(mut self, run: RunId) -> Self {
        self.state.by = By::Run(run);
        self
    }

    #[must_use]
    pub fn record(self, entry: Entry) -> Recorded {
        Recorded::new(self.transaction, self.state.by).and(entry)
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
        Recorded::new(self.transaction, By::CORE).and(entry)
    }

    /// Saves an event of this source with what it led to.
    ///
    /// # Errors
    ///
    /// Returns an error when the event cannot be written as JSON.
    pub fn receive(self, source: &str, event: Event) -> sqlx::Result<Recorded> {
        Recorded::new(self.transaction, By::CORE).received(source, event)
    }
}
