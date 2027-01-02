use api::signals::Signal;
use sqlx::PgExecutor;

use super::CHANNEL;
use crate::columns::json;

/// Inside a transaction, it leaves with the commit.
pub(crate) async fn send(db: impl PgExecutor<'_>, signal: &Signal) -> sqlx::Result<()> {
    let signal = json(signal)?.to_string();
    sqlx::query!("select pg_notify($1, $2)", CHANNEL, signal)
        .execute(db)
        .await?;
    Ok(())
}
