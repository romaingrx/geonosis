use api::runs::RunResult;
use kernel::{
    authorization::{Action, Denied, Resource},
    ids::RunId,
    products::ProductName,
    runs::{Cause, Job, Moment, NotAccepted, Outcome, Output, Place, Run},
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    results::{self, HandedIn, InvalidResult},
    service::end,
    store::{self, Locked},
};
use crate::{
    context::Context,
    history::{Authorized, Change, Recorded},
    issues::{InvalidPlan, IssueFact, Plan},
    products::Product,
};

/// What a caller can do with runs.
#[derive(Clone, Debug)]
pub struct Runs(pub(super) Context);

#[derive(Debug, Error)]
pub enum HandInError {
    #[error("this run does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error(transparent)]
    NotAccepted(#[from] NotAccepted),
    #[error(transparent)]
    InvalidResult(#[from] InvalidResult),
    #[error(transparent)]
    InvalidPlan(#[from] InvalidPlan),
    #[error("a pod handed in before core saw its image, so it has to try again")]
    UnknownImage,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Runs {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Runs {
    pub(super) fn asking(&self) -> Result<RunId, HandInError> {
        self.0.caller().run().ok_or(HandInError::NotFound)
    }

    pub(super) async fn product(&self, run: RunId) -> Result<ProductName, HandInError> {
        let product = store::product(self.0.pool(), run).await?;
        product.ok_or(HandInError::NotFound)
    }

    /// Locks the run, for a caller who may hand in for it.
    pub(super) async fn lock(
        &self,
        product: &ProductName,
        run: RunId,
    ) -> Result<(Change<Authorized>, Locked), HandInError> {
        let mut change = self.0.begin().await?;
        let locked = store::lock(change.connection(), product, run)
            .await?
            .ok_or(HandInError::NotFound)?;
        let change = change
            .authorize(Action::HandInRun, Resource::new(product, locked.issue))
            .await
            .map_err(|error| error.or_hidden(HandInError::NotFound))?;
        Ok((change, locked))
    }

    pub(super) async fn open(
        &self,
        product: &Product,
        run: RunId,
        now: Moment,
    ) -> Result<Run, HandInError> {
        let (_, locked) = self.lock(&product.name, run).await?;
        self.check_open(&locked, now)?;
        Ok(locked.run)
    }

    /// Whether the run is still at work for this caller.
    pub(super) fn check_open(&self, locked: &Locked, now: Moment) -> Result<(), NotAccepted> {
        // Every run can break, so this asks only if the caller may hand in something.
        let anything = Outcome::Broken(Cause::Unusable);
        locked.run.hand_in(self.0.caller(), now, &anything)
    }

    /// Saves a result with everything that it changes. The same result can come twice, when
    /// the first answer got lost.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not hand in this result now, or when the result
    /// does not fit the run. Then nothing is written.
    pub async fn hand_in(
        &self,
        product: &Product,
        run: RunId,
        handed_in: &HandedIn,
        now: Moment,
    ) -> Result<(), HandInError> {
        let (mut change, locked) = self.lock(&product.name, run).await?;
        let db = change.connection();
        match self.check_open(&locked, now) {
            Err(NotAccepted::Ended) if locked.holds(handed_in) => return Ok(()),
            allowed => allowed?,
        }
        if locked.run.place == Place::Pod && locked.image.is_none() {
            return Err(HandInError::UnknownImage);
        }

        let outcome = judge(db, &locked, handed_in.result()).await?;
        let planned = match (results::plan(handed_in.result()), locked.issue) {
            (Some(plan), Some(issue)) => {
                let fact = IssueFact::planned(store::newest_plan(&mut *db, issue).await?, run);
                Some(Plan(plan).save(db, product, issue, &fact).await?)
            }
            _ => None,
        };
        let ended = end(db, &product.name, run, &outcome, Some(handed_in)).await?;
        let recorded = change.in_run(run).record(ended);
        planned
            .into_iter()
            .fold(recorded, Recorded::and)
            .save()
            .await?;
        Ok(())
    }
}

/// Compares the result with what is saved, and says how the run ended.
async fn judge(
    db: &mut PgConnection,
    locked: &Locked,
    result: &RunResult,
) -> Result<Outcome, HandInError> {
    let written = match (&locked.run.job, locked.issue) {
        (Job::TryChecks { checks } | Job::Check { checks, .. }, Some(issue)) => {
            Some(store::written(db, issue, checks).await?)
        }
        _ => None,
    };
    let outcome = results::outcome(&locked.run.job, result, written.as_ref())?;
    locked.run.accept(&outcome)?;
    if let Outcome::Passed(Output::Checks(commit)) = &outcome
        && store::is_written(db, locked.run.id, commit).await?
    {
        return Err(InvalidResult::SameChecks.into());
    }
    Ok(outcome)
}

impl Locked {
    fn holds(&self, handed_in: &HandedIn) -> bool {
        self.summary.as_deref() == Some(handed_in.summary())
            && self.report.as_ref() == Some(handed_in.result())
    }
}
