use std::str::FromStr as _;

use sqlx::{
    ConnectOptions as _, Connection as _, PgPool,
    migrate::{Migrate as _, MigrateError},
    postgres::{PgConnectOptions, PgPoolOptions},
};
use thiserror::Error;

/// The table where sqlx keeps the migrations that ran.
const HISTORY: &str = "_sqlx_migrations";

#[derive(Debug, Error)]
pub enum OpenError {
    #[error("cannot open the database: {0}")]
    Connect(#[from] sqlx::Error),
    #[error("cannot migrate the database: {0}")]
    Migrate(#[from] MigrateError),
}

/// Brings the database to the newest schema and connects to it.
///
/// # Errors
///
/// Returns an error when the database is out of reach or a migration fails.
pub async fn open(url: &str) -> Result<PgPool, OpenError> {
    let options = PgConnectOptions::from_str(url)?;

    // A migration may take longer than the limit that requests get.
    let mut connection = options.connect().await?;
    let mut migrator = sqlx::migrate!();
    let known: Vec<i64> = migrator.iter().map(|migration| migration.version).collect();
    // Two servers can start at the same time. Closing the connection unlocks.
    connection.lock().await?;
    connection.ensure_migrations_table(HISTORY).await?;
    let applied: Vec<i64> = connection
        .list_applied_migrations(HISTORY)
        .await?
        .iter()
        .map(|migration| migration.version)
        .collect();
    // After an update is rolled back, the database has every migration of this
    // program and then newer ones. Any other unknown migration was renamed or
    // deleted, and to go on could run it twice.
    migrator.set_ignore_missing(applied.starts_with(&known));
    migrator.run(&mut connection).await?;
    connection.close().await?;

    Ok(PgPoolOptions::new()
        .connect_with(options.options([("statement_timeout", "5s")]))
        .await?)
}
