use kernel::{
    authorization::{Action, Denied, Resource},
    ids::RunId,
    products::ProductName,
    runs::{Moment, NotAccepted},
};
use thiserror::Error;

use super::{Runs, store};
use crate::{
    decisions::{self, RunQuestion},
    issues,
};

#[derive(Debug, Error)]
pub enum AskError {
    #[error("this run does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error(transparent)]
    NotAccepted(#[from] NotAccepted),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl Runs {
    /// Asks the owner of the issue something. The run goes on, and once it has ended, the
    /// answer starts its job again. The same question can come twice, when the first answer
    /// of core got lost.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not ask something now.
    pub async fn ask(
        &self,
        product: &ProductName,
        run: RunId,
        question: &RunQuestion,
        now: Moment,
    ) -> Result<(), AskError> {
        let mut change = self.0.begin().await?;
        let locked = store::lock(change.connection(), product, run)
            .await?
            .ok_or(AskError::NotFound)?;
        let mut change = change
            .authorize(Action::HandInRun, Resource::new(product, locked.issue))
            .await
            .map_err(|error| error.or_hidden(AskError::NotFound))?;
        locked.run.ask(self.0.caller(), now)?;
        let issue = locked.issue.ok_or(NotAccepted::MayNotAsk)?;
        let db = change.connection();
        // Nobody can answer for an issue that was closed while the run was at work.
        let owner = issues::open_owner(&mut *db, issue)
            .await?
            .ok_or(NotAccepted::Ended)?;
        let asked = decisions::ask_from_run(db, product, issue, run, owner, question).await?;
        if let Some(asked) = asked {
            change.in_run(run).record(asked).save().await?;
        }
        Ok(())
    }
}
