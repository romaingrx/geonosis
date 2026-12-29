use api::runs::RunResult;
use kernel::{
    authorization::{Action, Denied, Resource},
    ids::RunId,
    runs::{Cause, Job, Moment, NotAccepted, Outcome, Output},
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
    history::Recorded,
    issues::{self, InvalidPlan, IssueFact, Plan},
    products::Product,
};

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
        let resource = Resource::new(&product.name, locked.issue);
        let mut change = change
            .authorize(Action::HandInRun, resource)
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
        let planned = match (results::plan(handed_in.result()), locked.issue) {
            (Some(plan), Some(issue)) => {
                let fact = IssueFact::planned(store::newest_plan(&mut *db, issue).await?, run);
                Some(Plan(plan).save(db, product, issue, &fact).await?)
            }
            _ => None,
        };
        let asked = match (results::question(handed_in.result()), locked.issue) {
            (Some(question), Some(issue)) => {
                // Nobody can answer for an issue that was closed while the run was at work.
                let owner = issues::open_owner(&mut *db, issue)
                    .await?
                    .ok_or(NotAccepted::Ended)?;
                question.ask(db, &product.name, issue, run, owner).await?
            }
            _ => None,
        };
        let ended = end(db, &product.name, run, &outcome, Some(handed_in)).await?;
        let recorded = change.in_run(run).record(ended);
        planned
            .into_iter()
            .chain(asked)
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
