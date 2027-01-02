use std::convert::Infallible;

use kernel::{
    authorization::{Action, Denied, Resource},
    ids::{GoalId, PersonId},
    issues::{IssueState, Title},
    products::ProductName,
    reasons::Reason,
    steps::{self, Blame},
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    Description, Issue, IssueFact,
    saved::{Saved, lock},
    store,
};
use crate::{
    context::Context,
    documents,
    goals::{self, GoalError, Words},
    history::{Authorized, Change, Entry, changed},
    numbers::{GoalNumber, IssueNumber},
    pages::Slice,
    products::Product,
    runs,
};

/// What a caller can do with issues.
#[derive(Clone, Debug)]
pub struct Issues(pub(super) Context);

#[derive(Debug, Error)]
pub enum DropError {
    #[error("issue {0} does not exist in this product")]
    NotFound(IssueNumber),
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("a part of this issue is on main or on its way there, or it is closed")]
    TooLate,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Debug, Error)]
pub(crate) enum IssueError {
    #[error("issue {0} does not exist")]
    NotFound(IssueNumber),
    #[error("goal {0} does not exist in this product")]
    UnknownGoal(GoalNumber),
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error(transparent)]
    NewGoal(#[from] GoalError),
    #[error(transparent)]
    Runs(#[from] runs::DetailsError),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Infallible> for IssueError {
    fn from(never: Infallible) -> Self {
        match never {}
    }
}

impl From<Context> for Issues {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

/// Whoever opens an issue owns it, so somebody always answers its questions.
async fn open(
    change: &mut Change<Authorized>,
    title: &Title,
    goal: Option<GoalId>,
) -> Result<(Issue, Entry), IssueError> {
    let empty = Description::default();
    let document = documents::create::<_, IssueError>(change, &empty).await?;
    let owner = change.person();
    let product = change.product().clone();
    let issue = store::insert(change.connection(), document, &product, title, owner, goal).await?;
    let created = issue.created()?;
    Ok((issue, created))
}

impl Issues {
    pub(crate) async fn get(&self, number: IssueNumber) -> Result<Issue, IssueError> {
        store::find(self.0.pool(), self.0.reader()?, number)
            .await?
            .ok_or(IssueError::NotFound(number))
    }

    /// Of all goals when there is no `goal`.
    pub(crate) async fn list(
        &self,
        goal: Option<GoalNumber>,
        slice: &Slice<IssueNumber>,
    ) -> Result<Vec<Issue>, IssueError> {
        Ok(store::list(self.0.pool(), self.0.reader()?, goal, slice).await?)
    }

    pub(crate) async fn create(
        &self,
        product: &ProductName,
        title: &Title,
        goal: Option<GoalNumber>,
    ) -> Result<Issue, IssueError> {
        let change = self.0.begin().await?;
        let mut change = change
            .authorize(Action::WriteIssue, Resource::product(product))
            .await
            .map_err(|error| error.or_hidden(IssueError::NotAllowed(Denied::Hidden)))?;
        let db = change.connection();
        let goal = match goal {
            Some(number) => Some(
                goals::find_by_number(db, product, number)
                    .await?
                    .ok_or(IssueError::UnknownGoal(number))?
                    .id,
            ),
            None => None,
        };
        let (issue, opened) = open(&mut change, title, goal).await?;
        change.record(opened).save().await?;
        Ok(issue)
    }

    /// Saves a goal and its first issue, or neither.
    pub(crate) async fn create_with_goal(
        &self,
        product: &ProductName,
        title: &Title,
        words: &Words,
    ) -> Result<Issue, IssueError> {
        let change = self.0.begin().await?;
        let mut change = change
            .authorize(Action::WriteIssue, Resource::product(product))
            .await
            .map_err(|error| error.or_hidden(IssueError::NotAllowed(Denied::Hidden)))?;
        let (goal, created) = goals::create(&mut change, words).await?;
        let (issue, opened) = open(&mut change, title, Some(goal.id)).await?;
        change.record(created).and(opened).save().await?;
        Ok(issue)
    }

    /// Closes an issue that nobody wants any more. Core stops its runs afterwards.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not drop it, or when it is too late.
    pub async fn drop(
        &self,
        product: &Product,
        number: IssueNumber,
        reason: &Reason,
    ) -> Result<(), DropError> {
        let mut change = self.0.begin().await?;
        let saved = lock(change.connection(), product, number)
            .await?
            .ok_or(DropError::NotFound(number))?;
        let mut change = change
            .authorize(Action::DropIssue, Resource::issue(&product.name, saved.id))
            .await
            .map_err(|error| error.or_hidden(DropError::NotFound(number)))?;
        if !steps::can_be_dropped(&saved.issue) {
            return Err(DropError::TooLate);
        }
        changed(store::drop(change.connection(), saved.id, reason).await?)?;
        change
            .record(saved.entry(&IssueFact::dropped(saved.issue.state))?)
            .save()
            .await?;
        Ok(())
    }
}

/// What core does with an issue, inside its own change.
impl Saved {
    pub(crate) async fn advance(
        &self,
        db: &mut PgConnection,
        to: IssueState,
    ) -> sqlx::Result<Entry> {
        changed(store::advance(db, self.id, self.issue.state, to).await?)?;
        self.entry(&IssueFact::advanced(self.issue.state, to))
    }

    pub(crate) async fn give_to(
        &self,
        db: &mut PgConnection,
        person: PersonId,
    ) -> sqlx::Result<Entry> {
        changed(store::give_to(db, self.id, self.issue.owner, person).await?)?;
        self.entry(&IssueFact::reassigned(self.issue.owner, person))
    }

    /// Begins the next attempt.
    pub(crate) async fn go_back(
        &self,
        db: &mut PgConnection,
        to: IssueState,
        blame: Blame,
    ) -> sqlx::Result<Entry> {
        changed(store::go_back(db, self.id, self.issue.state, to, blame).await?)?;
        self.entry(&IssueFact::went_back(self.issue.state, to, blame))
    }

    /// What the next builder has to know about the attempt that is over.
    pub(crate) fn set_back(&self) -> sqlx::Result<Vec<Entry>> {
        let setbacks = self.issue.setbacks();
        let facts = setbacks.iter().map(IssueFact::set_back);
        facts.map(|fact| self.entry(&fact)).collect()
    }
}
