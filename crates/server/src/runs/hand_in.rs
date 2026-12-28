use api::runs::RunResult;
use kernel::{
    ids::RunId,
    rights::{Denied, Permission},
    runs::{Cause, Job, Moment, NotAccepted, Outcome, Output},
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    results::{self, HandedIn, InvalidResult},
    service::end,
    store::{self, Locked},
};
use crate::{context::Context, history::Target, issues::InvalidPlan, products::Product};

/// What a caller can do with runs.
#[derive(Clone, Debug)]
pub struct Runs(Context);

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
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Runs {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Runs {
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
        let mut change = self.0.begin().await?;
        let locked = store::lock(change.connection(), &product.name, run)
            .await?
            .ok_or(HandInError::NotFound)?;
        let target = Target {
            product: &product.name,
            issue: locked.issue,
        };
        let mut change = change
            .allow(Permission::HandIn, target)
            .await
            .map_err(|error| error.or_hidden(HandInError::NotFound))?;
        let db = change.connection();
        // Every run can break, so this asks only if the caller may hand in something.
        let anything = Outcome::Broken(Cause::Unusable);
        match locked.run.hand_in(self.0.caller(), now, &anything) {
            Err(NotAccepted::Ended) if locked.holds(handed_in) => return Ok(()),
            allowed => allowed?,
        }

        let outcome = judge(db, &locked, handed_in.result()).await?;
        if let (Some(plan), Some(issue)) = (results::plan(handed_in.result()), locked.issue) {
            plan.save(db, product, issue).await?;
        }
        let ended = end(db, &product.name, run, &outcome, Some(handed_in)).await?;
        change.in_run(run).record(ended).save().await?;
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
