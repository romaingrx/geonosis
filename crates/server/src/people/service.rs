use kernel::ids::PersonId;
use sqlx::PgPool;
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{Login, store};
use crate::database::CONNECT_LIMIT;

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
    Ok(timeout(CONNECT_LIMIT, store::make_admin(pool, person)).await??)
}

async fn find_or_save(pool: &PgPool, login: &Login) -> sqlx::Result<PersonId> {
    let mut transaction = pool.begin().await?;
    let new = store::insert_actor(&mut *transaction, login).await?;
    let person = store::find_or_insert(&mut *transaction, new, login).await?;
    if person == new {
        transaction.commit().await?;
    } else {
        transaction.rollback().await?;
    }
    Ok(person)
}
