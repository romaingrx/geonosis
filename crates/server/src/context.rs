use kernel::{actors::Caller, authorization::Denied, ids::PersonId};
use sqlx::{PgPool, Postgres, Transaction};

use crate::history::{Change, Open};

/// What every service needs for one request. It lives as long as the request, and knows
/// nothing about HTTP. What a service needs next, such as another client, joins it here.
#[derive(Clone, Debug)]
pub struct Context {
    pool: PgPool,
    caller: Caller,
}

/// Whose roles decide what a query returns.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Reader(PersonId);

impl Reader {
    pub(crate) const fn person(self) -> PersonId {
        self.0
    }
}

impl Context {
    #[must_use]
    pub const fn new(pool: PgPool, caller: Caller) -> Self {
        Self { pool, caller }
    }

    /// For a read. A write goes through [`Self::begin`].
    pub(crate) const fn pool(&self) -> &PgPool {
        &self.pool
    }

    pub(crate) const fn caller(&self) -> Caller {
        self.caller
    }

    /// A run gets what it needs from core, so it reads nothing itself.
    pub(crate) fn reader(&self) -> Result<Reader, Denied> {
        self.caller.person().map(Reader).ok_or(Denied::Refused)
    }

    /// For several reads that must agree with each other. It cannot write.
    pub(crate) async fn snapshot(&self) -> sqlx::Result<Transaction<'static, Postgres>> {
        self.pool
            .begin_with("begin isolation level repeatable read read only")
            .await
    }

    pub(crate) async fn begin(&self) -> sqlx::Result<Change<Open>> {
        Change::begin(&self.pool, self.caller).await
    }
}
