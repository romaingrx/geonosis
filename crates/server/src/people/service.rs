use kernel::ids::PersonId;
use sqlx::PgPool;
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{Login, PersonFact, store};
use crate::{
    database::CONNECT_LIMIT,
    history::{Change, Entry},
};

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

/// None when core does not know a person with this login, in capital or small letters.
///
/// # Errors
///
/// Returns an error when the database fails or does not answer in time.
pub async fn find(pool: &PgPool, login: &Login) -> Result<Option<PersonId>, EnrollError> {
    Ok(timeout(CONNECT_LIMIT, store::find(pool, login)).await??)
}

/// Lets this person see and do everything that a person may.
///
/// # Errors
///
/// Returns an error when the database fails or does not answer in time.
pub async fn make_admin(pool: &PgPool, person: PersonId) -> Result<(), EnrollError> {
    Ok(timeout(CONNECT_LIMIT, promote(pool, person)).await??)
}

async fn find_or_save(pool: &PgPool, login: &Login) -> sqlx::Result<PersonId> {
    let mut change = Change::by_core(pool).await?;
    let db = change.connection();
    let new = store::insert_actor(&mut *db, login).await?;
    let person = store::find_or_insert(db, new, login).await?;
    if person == new {
        let added = Entry::without_product(person, &PersonFact::Added)?;
        change.record(added).save().await?;
    }
    Ok(person)
}

async fn promote(pool: &PgPool, person: PersonId) -> sqlx::Result<()> {
    let mut change = Change::by_core(pool).await?;
    if store::make_admin(change.connection(), person).await? {
        let promoted = Entry::without_product(person, &PersonFact::PROMOTED)?;
        change.record(promoted).save().await?;
    }
    Ok(())
}
