use std::time::Duration;

use sqlx::{
    Connection as _, Either, PgPool, Postgres,
    pool::PoolConnection,
    postgres::{PgAdvisoryLock, PgAdvisoryLockGuard},
};
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

/// The name of the lock that makes one server core. It must stay the same, because during an
/// update the old server and the new one both ask for it.
const LOCK: &str = "geonosis core";

/// Proof that this server is the only core.
pub(super) struct Leader {
    lock: PgAdvisoryLockGuard<PoolConnection<Postgres>>,
    limit: Duration,
}

#[derive(Debug, Error)]
pub(super) enum LeaderError {
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
    #[error("the connection that holds the lock gave no answer in time")]
    Silent(#[from] Elapsed),
}

impl Leader {
    /// Returns None while another server is core.
    pub(super) async fn elect(pool: &PgPool, limit: Duration) -> Result<Option<Self>, LeaderError> {
        let mut connection = pool.acquire().await?;
        // Dropped halfway, `try_acquire` can leave the lock on a connection of the pool.
        connection.close_on_drop();
        // Not `acquire`: the pool ends a query that waits for long.
        Ok(
            match PgAdvisoryLock::new(LOCK).try_acquire(connection).await? {
                Either::Left(lock) => Some(Self { lock, limit }),
                Either::Right(_) => None,
            },
        )
    }

    /// Fails when the lock may be lost, because Postgres gives it away when its connection
    /// breaks.
    pub(super) async fn confirm(&mut self) -> Result<(), LeaderError> {
        Ok(timeout(self.limit, self.lock.ping()).await??)
    }
}
