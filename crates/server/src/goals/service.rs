use kernel::products::ProductName;
use thiserror::Error;

use super::{Created, EditNumber, Edited, Goal, InvalidRevision, Words, store};
use crate::{
    context::Context,
    history::{Entry, Subject},
    keys::Key as _,
    numbers::GoalNumber,
};

/// What a caller can do with goals.
#[derive(Clone, Debug)]
pub struct Goals(Context);

#[derive(Debug, Error)]
pub enum GoalError {
    #[error("goal {0} does not exist")]
    NotFound(GoalNumber),
    #[error(transparent)]
    InvalidRevision(#[from] InvalidRevision),
    #[error("a run cannot change a goal")]
    NotAllowed,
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
    /// Saves a new goal. Whoever creates it owns it, and is asked to approve it later.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller is a run or a revision is wrong.
    pub async fn create(&self, product: &ProductName, words: &Words) -> Result<Goal, GoalError> {
        let owner = self.0.caller().person().ok_or(GoalError::NotAllowed)?;
        EditNumber::FIRST.check(&[], &words.text().criteria, false)?;

        let mut change = self.0.begin().await?;
        let goal = store::insert(change.connection(), product, owner, words).await?;
        let created = Created { id: goal.id.uuid() };
        let entry = Entry::new(product, Subject::Goal(goal.number), &created)?;
        change.record(entry).save().await?;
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
        let caller = self.0.caller();
        caller.person().ok_or(GoalError::NotAllowed)?;
        let may_reword = caller.answers().is_ok();

        let mut change = self.0.begin().await?;
        let old = store::lock(change.connection(), number)
            .await?
            .ok_or(GoalError::NotFound(number))?;
        if read != old.edit {
            return Err(GoalError::Outdated);
        }
        read.next()
            .check(&old.text.criteria, &words.text().criteria, may_reword)?;
        let edit = store::update(change.connection(), old.id, read, &words)
            .await?
            .ok_or(GoalError::Outdated)?;
        let edited = Edited { edit: edit.get() };
        let entry = Entry::new(&old.product, Subject::Goal(number), &edited)?;
        change.record(entry).save().await?;
        Ok(Goal {
            edit,
            text: words.into_text(),
            ..old
        })
    }
}
