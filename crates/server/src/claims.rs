//! Builds that people take to their own machine.
//!
//! A claim is an open build with an owner, and its id is the number of the claim. Whoever
//! lost it holds the id of a run that has ended, so they can write nothing.

use std::time::Duration;

use kernel::{
    ids::{PersonId, RunId},
    repos::Commits,
    runs::{Job, Moment, Outcome, Place, Run},
    steps::{self, NotClaimed},
};
use sqlx::PgConnection;
use thiserror::Error;

use crate::{
    context::Context,
    issues::{self, Saved},
    numbers::IssueNumber,
    products::Product,
    runs::{self, NewRun},
    steps::see_landings,
};

/// A claim that nobody renews ends after this time.
const LIFETIME: Duration = Duration::from_hours(24);

/// What a caller can do with claims.
#[derive(Clone, Debug)]
pub struct Claims(Context);

#[derive(Debug, Error)]
pub enum ClaimError {
    #[error("issue {0} does not exist in this product")]
    IssueNotFound(IssueNumber),
    #[error(transparent)]
    NotClaimed(#[from] NotClaimed),
    #[error("only `geo` on the own machine of a person can hold a claim")]
    NotLocal,
    #[error("you do not hold this claim")]
    NotHeld,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Claims {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Claims {
    /// Gives the build of this issue to one person. Of several callers at once, one wins.
    ///
    /// # Errors
    ///
    /// Returns an error when there is nothing to build, or somebody builds it.
    pub async fn claim(
        &self,
        product: &Product,
        number: IssueNumber,
        main: Commits,
        now: Moment,
    ) -> Result<RunId, ClaimError> {
        let person = self.0.caller().local().ok_or(ClaimError::NotLocal)?;
        let mut change = self.0.begin().await?;
        let db = change.connection();
        let saved = find(db, product, number).await?;
        let main = see_landings(db, saved.id, main).await?;
        let new = NewRun {
            job: &steps::claim(&saved.issue, &main)?,
            place: Place::Local(person),
            expires_at: now.plus(LIFETIME),
        };
        let (run, asked) = runs::ask(db, &saved, &new)
            .await?
            .ok_or(NotClaimed::Taken)?;
        let started = runs::start(db, &product.name, run).await?;
        change.record(asked).and(started).save().await?;
        Ok(run)
    }

    /// Keeps a claim for another day. Every command of `geo` does this.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller does not hold this claim any more.
    pub async fn renew(
        &self,
        product: &Product,
        claim: RunId,
        now: Moment,
    ) -> Result<(), ClaimError> {
        let person = self.0.caller().local().ok_or(ClaimError::NotLocal)?;
        let mut change = self.0.begin_for(claim).await?;
        let db = change.connection();
        let until = now.plus(LIFETIME);
        let renewed = runs::renew(db, &product.name, claim, person, now, until)
            .await?
            .ok_or(ClaimError::NotHeld)?;
        change.record(renewed).save().await?;
        Ok(())
    }

    /// Ends the claim on this issue, so that somebody else can build it. The person who holds
    /// it can do that, and so can the owner of the issue.
    ///
    /// # Errors
    ///
    /// Returns an error when nobody holds the issue, or the caller may not free it.
    pub async fn release(&self, product: &Product, number: IssueNumber) -> Result<(), ClaimError> {
        let person = self.0.caller().person().ok_or(ClaimError::NotLocal)?;
        let mut change = self.0.begin().await?;
        let db = change.connection();
        let saved = find(db, product, number).await?;
        let claim = saved
            .issue
            .runs
            .iter()
            .find(|run| is_held_by(run, person) || (saved.issue.owner == person && is_claim(run)))
            .ok_or(ClaimError::NotHeld)?;
        let ended = runs::end(db, &product.name, claim.id, &Outcome::Stopped, None).await?;
        change.record(ended).save().await?;
        Ok(())
    }
}

async fn find(
    db: &mut PgConnection,
    product: &Product,
    number: IssueNumber,
) -> Result<Saved, ClaimError> {
    issues::lock(db, product, number)
        .await?
        .ok_or(ClaimError::IssueNotFound(number))
}

const fn is_claim(run: &Run) -> bool {
    run.is_open() && matches!((&run.job, run.place), (Job::Build { .. }, Place::Local(_)))
}

fn is_held_by(run: &Run, person: PersonId) -> bool {
    is_claim(run) && run.place == Place::Local(person)
}
