use kernel::{
    actors::{By, Caller},
    ids::RunId,
};
use sqlx::PgPool;

use crate::history::Change;

/// What every service needs for one request. It lives as long as the request, and knows
/// nothing about HTTP. What a service needs next, such as another client, joins it here.
#[derive(Clone, Debug)]
pub struct Context {
    pool: PgPool,
    caller: Caller,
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

    /// Begins a change that the caller makes.
    pub(crate) async fn begin(&self) -> sqlx::Result<Change> {
        Change::begin(&self.pool, self.caller.into()).await
    }

    /// Begins a change that is the work of this run, also when `geo` sends it. The caller
    /// must hold the run.
    pub(crate) async fn begin_for(&self, run: RunId) -> sqlx::Result<Change> {
        Change::begin(&self.pool, By::Run(run)).await
    }
}
