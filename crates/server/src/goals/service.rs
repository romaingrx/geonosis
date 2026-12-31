use kernel::{
    authorization::{Action, Denied, Resource},
    products::ProductName,
};
use thiserror::Error;

use super::{EditNumber, Goal, InvalidRevision, Words, store};
use crate::{context::Context, numbers::GoalNumber};

/// What a caller can do with goals.
#[derive(Clone, Debug)]
pub struct Goals(Context);

#[derive(Debug, Error)]
pub enum GoalError {
    #[error("goal {0} does not exist")]
    NotFound(GoalNumber),
    #[error(transparent)]
    InvalidRevision(#[from] InvalidRevision),
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("the goal changed after you read it")]
    Outdated,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Goals {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Goals {
    pub(super) async fn get(&self, number: GoalNumber) -> Result<Goal, GoalError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        store::find_for(&mut db, reader, number)
            .await?
            .ok_or(GoalError::NotFound(number))
    }

    /// Saves a new goal. Whoever creates it owns it, and is asked to approve it later.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not write goals here or a revision is wrong.
    pub async fn create(&self, product: &ProductName, words: &Words) -> Result<Goal, GoalError> {
        EditNumber::FIRST.check(&[], &words.text().criteria, false)?;

        let change = self.0.begin().await?;
        let mut change = change
            .authorize(Action::WriteGoal, Resource::product(product))
            .await
            .map_err(|error| error.or_hidden(GoalError::NotAllowed(Denied::Hidden)))?;
        let owner = change.person();
        let goal = store::insert(change.connection(), product, owner, words).await?;
        change.record(goal.created()?).save().await?;
        Ok(goal)
    }

    /// Saves new words for a goal, for a caller who read the edit `read`. A new meaning needs
    /// a new yes, because it has another version.
    ///
    /// # Errors
    ///
    /// Returns an error when the goal changed since the caller read it, or gets a change that
    /// the caller may not make.
    pub async fn edit(
        &self,
        number: GoalNumber,
        read: EditNumber,
        words: Words,
    ) -> Result<Goal, GoalError> {
        let mut change = self.0.begin().await?;
        let old = store::lock(change.connection(), number)
            .await?
            .ok_or(GoalError::NotFound(number))?;
        let mut change = change
            .authorize(Action::WriteGoal, Resource::product(&old.product))
            .await
            .map_err(|error| error.or_hidden(GoalError::NotFound(number)))?;
        let may_reword = change.require(Action::RewordGoal).is_ok();
        if read != old.edit {
            return Err(GoalError::Outdated);
        }
        read.next()
            .check(&old.text.criteria, &words.text().criteria, may_reword)?;
        let edit = store::update(change.connection(), old.id, read, &words)
            .await?
            .ok_or(GoalError::Outdated)?;
        let goal = Goal {
            edit,
            text: words.into_text(),
            ..old
        };
        change.record(goal.edited(read)?).save().await?;
        Ok(goal)
    }
}
