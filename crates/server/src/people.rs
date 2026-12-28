use kernel::ids::PersonId;
use sqlx::PgPool;

use crate::keys::Key as _;

/// Finds the person with this login, in capital or small letters, and saves them when
/// they are new.
///
/// # Errors
///
/// Returns an error when the login is empty or the database fails.
pub async fn enroll(pool: &PgPool, login: &str) -> sqlx::Result<PersonId> {
    // An update that changes nothing makes Postgres return the row that exists.
    let id = sqlx::query_scalar!(
        "insert into person (login) values ($1)
        on conflict (lower(login)) do update set login = excluded.login
        returning id",
        login,
    )
    .fetch_one(pool)
    .await?;
    Ok(PersonId::from_uuid(id))
}
