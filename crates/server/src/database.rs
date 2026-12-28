use std::str::FromStr as _;

use sqlx::{
    ConnectOptions as _, Connection as _, PgPool,
    migrate::MigrateError,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use thiserror::Error;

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
    sqlx::migrate!().run(&mut connection).await?;
    connection.close().await?;

    Ok(PgPoolOptions::new()
        .connect_with(options.options([("statement_timeout", "5s")]))
        .await?)
}
