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
    // An update that changes nothing makes Postgres return the row that exists.
    let enrolled = sqlx::query_scalar!(
        "insert into person (login) values ($1)
        on conflict (lower(login)) do update set login = excluded.login
        returning id",
        login.as_str(),
    )
    .fetch_one(pool);
    let id = timeout(CONNECT_LIMIT, enrolled).await??;
    Ok(PersonId::from_uuid(id))
}
