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

/// The name of a person on the code host.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Login(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("a login cannot be empty")]
pub struct InvalidLogin;

impl Login {
    /// # Errors
    ///
    /// Returns an error when the text is empty.
    pub fn parse(text: &str) -> Result<Self, InvalidLogin> {
        if text.is_empty() {
            Err(InvalidLogin)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// Finds the person with this login, in capital or small letters, and saves them when
/// they are new.
///
/// # Errors
///
/// Returns an error when the database fails or does not answer in time.
pub async fn enroll(pool: &PgPool, login: &Login) -> Result<PersonId, EnrollError> {
    Ok(timeout(CONNECT_LIMIT, find_or_save(pool, login)).await??)
}

/// Lets this person see and do everything that a person may.
///
/// # Errors
///
/// Returns an error when the database fails or does not answer in time.
pub async fn make_admin(pool: &PgPool, person: PersonId) -> Result<(), EnrollError> {
    let made = sqlx::query!(
        "update person set is_admin = true where id = $1",
        person.uuid(),
    )
    .execute(pool);
    timeout(CONNECT_LIMIT, made).await??;
    Ok(())
}

async fn find_or_save(pool: &PgPool, login: &Login) -> sqlx::Result<PersonId> {
    let mut transaction = pool.begin().await?;
    let new = sqlx::query_scalar!(
        "insert into actor (kind, name) values ('person', $1) returning id",
        login.as_str(),
    )
    .fetch_one(&mut *transaction)
    .await?;
    // An update that changes nothing makes Postgres return the row that exists.
    let person = sqlx::query_scalar!(
        "insert into person (id, login) values ($1, $2)
        on conflict (lower(login)) do update set login = person.login
        returning id",
        new,
        login.as_str(),
    )
    .fetch_one(&mut *transaction)
    .await?;
    if person == new {
        transaction.commit().await?;
    } else {
        transaction.rollback().await?;
    }
    Ok(PersonId::from_uuid(person))
}
