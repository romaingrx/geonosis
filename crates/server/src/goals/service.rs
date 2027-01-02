use api::goals as wire;
use kernel::{
    authorization::{Action, Denied, Resource},
    products::ProductName,
};
use thiserror::Error;

use super::{Goal, InvalidRevision, Summary, Words, details, store};
use crate::{
    context::Context,
    documents,
    history::{Authorized, Change, Entry},
    numbers::GoalNumber,
    pages::Slice,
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
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Goals {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

/// Whoever creates a goal owns it, and is asked to approve it later.
pub(crate) async fn create(
    change: &mut Change<Authorized>,
    words: &Words,
) -> Result<(Goal, Entry), GoalError> {
    let document = documents::create::<_, GoalError>(change, words).await?;
    let owner = change.person();
    let product = change.product().clone();
    let goal = store::insert(change.connection(), document, &product, owner).await?;
    let created = goal.created()?;
    Ok((goal, created))
}

impl Goals {
    pub(super) async fn get(&self, number: GoalNumber) -> Result<wire::Goal, GoalError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let goal = store::find_for(&mut db, reader, number)
            .await?
            .ok_or(GoalError::NotFound(number))?;
        Ok(details(&mut db, &goal).await?)
    }

    pub(super) async fn list(&self, slice: &Slice<GoalNumber>) -> Result<Vec<Summary>, GoalError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        Ok(store::list(&mut db, reader, slice).await?)
    }

    /// Saves a new goal.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not write goals here or a revision is wrong.
    pub async fn create(&self, product: &ProductName, words: &Words) -> Result<Goal, GoalError> {
        let change = self.0.begin().await?;
        let mut change = change
            .authorize(Action::WriteGoal, Resource::product(product))
            .await
            .map_err(|error| error.or_hidden(GoalError::NotAllowed(Denied::Hidden)))?;
        let (goal, created) = create(&mut change, words).await?;
        change.record(created).save().await?;
        Ok(goal)
    }
}
