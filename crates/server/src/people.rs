use kernel::ids::PersonId;
use sqlx::PgPool;
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use crate::{database::CONNECT_LIMIT, keys::Key as _};

#[derive(Debug, Error)]
pub enum EnrollError {
    #[error(transparent)]
    Database(#[from] sqlx::Error),
    #[error("the database did not answer in time")]
    Silent(#[from] Elapsed),
}

/// Finds the person with this login, in capital or small letters, and saves them when
/// they are new.
///
/// # Errors
///
/// Returns an error when the login is empty or the database fails.
pub async fn enroll(pool: &PgPool, login: &str) -> Result<PersonId, EnrollError> {
    // An update that changes nothing makes Postgres return the row that exists.
    let enrolled = sqlx::query_scalar!(
        "insert into person (login) values ($1)
        on conflict (lower(login)) do update set login = excluded.login
        returning id",
        login,
    )
    .fetch_one(pool);
    let id = timeout(CONNECT_LIMIT, enrolled).await??;
    Ok(PersonId::from_uuid(id))
}
