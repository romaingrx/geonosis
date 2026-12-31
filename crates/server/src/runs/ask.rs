use kernel::{
    ids::RunId,
    products::ProductName,
    runs::{Moment, NotAccepted},
};

use super::{HandInError, Runs};
use crate::{
    decisions::{self, RunQuestion},
    issues,
};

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
    ) -> Result<(), HandInError> {
        let (mut change, locked) = self.lock(product, run).await?;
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
