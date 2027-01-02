use kernel::ids::PersonId;
use sqlx::PgPool;
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{Account, Login, PersonFact, store};
use crate::{
    database::CONNECT_LIMIT,
    history::{Change, Entry, Recorded},
};

#[derive(Debug, Error)]
pub enum EnrollError {
    #[error(transparent)]
    Database(#[from] sqlx::Error),
    #[error("the person `{0}` has another account there")]
    OtherAccount(String),
    #[error("the account got the login `{0}`, which another person has")]
    LoginTaken(String),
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

/// Finds the person with this account, also after they changed their login. Otherwise the
/// account goes to the person with this login.
///
/// # Errors
///
/// Returns an error when the person has another account in that system already, when another
/// person has the login, or when the database fails or does not answer in time.
pub async fn enroll_account(
    pool: &PgPool,
    login: &Login,
    account: &Account,
) -> Result<PersonId, EnrollError> {
    timeout(CONNECT_LIMIT, find_or_link(pool, login, account)).await?
}

/// None when core does not know a person with this login, in capital or small letters.
///
/// # Errors
///
/// Returns an error when the database fails or does not answer in time.
pub async fn find(pool: &PgPool, login: &Login) -> Result<Option<PersonId>, EnrollError> {
    Ok(timeout(CONNECT_LIMIT, store::find(pool, login)).await??)
}

/// Lets this person see and do everything that a person may, and nobody else. Who was an admin
/// before keeps their roles in products.
///
/// # Errors
///
/// Returns an error when the database fails or does not answer in time.
pub async fn make_only_admin(pool: &PgPool, person: PersonId) -> Result<(), EnrollError> {
    Ok(timeout(CONNECT_LIMIT, replace_admin(pool, person)).await??)
}

async fn find_or_link(
    pool: &PgPool,
    login: &Login,
    account: &Account,
) -> Result<PersonId, EnrollError> {
    let mut change = Change::by_core(pool).await?;
    if let Some(person) = store::of_account(change.connection(), account).await? {
        let with_login = store::find(change.connection(), login).await?;
        if with_login.is_some_and(|other| other != person) {
            return Err(EnrollError::LoginTaken(login.as_str().to_owned()));
        }
        if store::rename(change.connection(), person, login).await? {
            let renamed = Entry::without_product(person, &PersonFact::Renamed)?;
            change.record(renamed).save().await?;
        }
        return Ok(person);
    }
    drop(change);
    let person = find_or_save(pool, login).await?;
    if link(pool, person, account).await? {
        Ok(person)
    } else {
        Err(EnrollError::OtherAccount(login.as_str().to_owned()))
    }
}

/// False when the person has another account there.
async fn link(pool: &PgPool, person: PersonId, account: &Account) -> sqlx::Result<bool> {
    let mut change = Change::by_core(pool).await?;
    if !store::link(change.connection(), person, account).await? {
        return Ok(false);
    }
    let system = account.system;
    let linked = Entry::without_product(person, &PersonFact::Linked { system })?;
    change.record(linked).save().await?;
    Ok(true)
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

async fn replace_admin(pool: &PgPool, person: PersonId) -> sqlx::Result<()> {
    let mut change = Change::by_core(pool).await?;
    let mut facts = Vec::new();
    for other in store::demote_others(change.connection(), person).await? {
        facts.push(Entry::without_product(other, &PersonFact::DEMOTED)?);
    }
    if store::promote(change.connection(), person).await? {
        facts.push(Entry::without_product(person, &PersonFact::PROMOTED)?);
    }
    let mut facts = facts.into_iter();
    if let Some(first) = facts.next() {
        facts
            .fold(change.record(first), Recorded::and)
            .save()
            .await?;
    }
    Ok(())
}
