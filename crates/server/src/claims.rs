//! Builds that people take to their own machine.
//!
//! A claim is an open build with an owner, and its id is the number of the claim. Whoever
//! lost it holds the id of a run that has ended, so they can write nothing.

use kernel::{
    actors::{Actor, Caller},
    ids::{PersonId, RunId},
    repos::Commits,
    runs::{Job, Moment, Outcome, Place, Run},
    steps::{self, NotClaimed},
};
use sqlx::{PgConnection, PgPool};
use thiserror::Error;

use crate::{
    history::Change,
    issues::{self, Saved},
    products::Product,
    runs::{self, NewRun},
    steps::see_landings,
};

/// Seconds until a claim ends that nobody renews: one day.
const LIFETIME: u64 = 86_400;

#[derive(Debug, Error)]
pub enum ClaimError {
    #[error("issue {0} does not exist in this product")]
    IssueNotFound(i32),
    #[error(transparent)]
    NotClaimed(#[from] NotClaimed),
    #[error("only `geo` on the own machine of a person can hold a claim")]
    NotLocal,
    #[error("you do not hold this claim")]
    NotHeld,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// Gives the build of this issue to one person. Of several callers at once, one wins.
///
/// # Errors
///
/// Returns an error when there is nothing to build, or somebody builds it.
pub async fn claim(
    pool: &PgPool,
    product: &Product,
    caller: Caller,
    number: i32,
    main: Commits,
    now: Moment,
) -> Result<RunId, ClaimError> {
    let person = local(caller)?;
    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let saved = find(db, product, number).await?;
    let main = see_landings(db, saved.id, main).await?;
    let job = steps::claim(&saved.issue, &main)?;
    let new = NewRun {
        product: &product.name,
        issue: saved.id,
        attempt: saved.issue.attempt,
        job: &job,
        place: Place::Local(person),
        expires_at: end_of(now),
    };
    let (run, asked) = runs::ask(db, caller.into(), &new)
        .await?
        .ok_or(NotClaimed::Taken)?;
    let started = runs::start(db, caller.into(), &product.name, run).await?;
    change.record(asked)?.and(started)?.save().await?;
    Ok(run)
}

/// Keeps a claim for another day. Every command of `geo` does this.
///
/// # Errors
///
/// Returns an error when the caller does not hold this claim any more.
pub async fn renew(
    pool: &PgPool,
    product: &Product,
    caller: Caller,
    claim: RunId,
    now: Moment,
) -> Result<(), ClaimError> {
    let person = local(caller)?;
    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let renewed = runs::renew(db, &product.name, claim, person, now, end_of(now))
        .await?
        .ok_or(ClaimError::NotHeld)?;
    change.record(renewed)?.save().await?;
    Ok(())
}

/// Ends the claim on this issue, so that somebody else can build it. The person who holds
/// it can do that, and so can the owner of the issue.
///
/// # Errors
///
/// Returns an error when nobody holds the issue, or the caller may not free it.
pub async fn release(
    pool: &PgPool,
    product: &Product,
    caller: Caller,
    number: i32,
) -> Result<(), ClaimError> {
    let person = match caller {
        Caller::Web(person) | Caller::Geo(person) => person,
        Caller::Run(_) => return Err(ClaimError::NotLocal),
    };
    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let saved = find(db, product, number).await?;
    let claim = saved
        .issue
        .runs
        .iter()
        .find(|run| is_held_by(run, person) || (saved.issue.owner == person && is_claim(run)))
        .ok_or(ClaimError::NotHeld)?;
    let actor = Actor::from(caller);
    let ended = runs::end(db, actor, &product.name, claim.id, &Outcome::Stopped, None).await?;
    change.record(ended)?.save().await?;
    Ok(())
}

const fn local(caller: Caller) -> Result<PersonId, ClaimError> {
    match caller {
        Caller::Geo(person) => Ok(person),
        Caller::Web(_) | Caller::Run(_) => Err(ClaimError::NotLocal),
    }
}

async fn find(db: &mut PgConnection, product: &Product, number: i32) -> Result<Saved, ClaimError> {
    issues::lock(db, product, number)
        .await?
        .ok_or(ClaimError::IssueNotFound(number))
}

const fn end_of(now: Moment) -> Moment {
    Moment(now.0.saturating_add(LIFETIME))
}

const fn is_claim(run: &Run) -> bool {
    run.is_open() && matches!((&run.job, run.place), (Job::Build { .. }, Place::Local(_)))
}

fn is_held_by(run: &Run, person: PersonId) -> bool {
    is_claim(run) && run.place == Place::Local(person)
}
