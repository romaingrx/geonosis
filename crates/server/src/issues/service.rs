use kernel::{
    issues::{IssueState, Title},
    products::ProductName,
    reasons::Reason,
    rights::{Denied, Permission},
    steps::{self, Blame},
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    Advanced, Dropped, Issue, WentBack,
    saved::{Saved, lock},
    store,
};
use crate::{
    context::Context,
    history::{AllowError, Entry, Target, changed},
    numbers::IssueNumber,
    pages::Slice,
    products::Product,
};

/// What a caller can do with issues.
#[derive(Clone, Debug)]
pub struct Issues(Context);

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
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<AllowError> for IssueError {
    fn from(error: AllowError) -> Self {
        error.or_hidden(Denied::Hidden.into())
    }
}

impl From<Context> for Issues {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Issues {
    pub(crate) async fn get(&self, number: IssueNumber) -> Result<Issue, IssueError> {
        store::find(self.0.pool(), self.0.reader()?, number)
            .await?
            .ok_or(IssueError::NotFound(number))
    }

    pub(crate) async fn list(&self, slice: &Slice<IssueNumber>) -> Result<Vec<Issue>, IssueError> {
        Ok(store::list(self.0.pool(), self.0.reader()?, slice).await?)
    }

    /// Whoever creates an issue owns it, so somebody always answers its questions.
    pub(crate) async fn create(
        &self,
        product: &ProductName,
        title: &Title,
    ) -> Result<Issue, IssueError> {
        let change = self.0.begin().await?;
        let mut change = change
            .allow(Permission::WriteIssue, Target::product(product))
            .await?;
        let owner = change.person();
        let issue = store::insert(change.connection(), product, title, owner).await?;
        change.record(issue.created()?).save().await?;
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
            .allow(
                Permission::DropIssue,
                Target::issue(&product.name, saved.id),
            )
            .await
            .map_err(|error| error.or_hidden(DropError::NotFound(number)))?;
        if !steps::can_be_dropped(&saved.issue) {
            return Err(DropError::TooLate);
        }
        changed(store::drop(change.connection(), saved.id, reason).await?)?;
        change.record(saved.entry(&Dropped)?).save().await?;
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
        self.entry(&Advanced::new(to))
    }

    /// Begins the next attempt.
    pub(crate) async fn go_back(
        &self,
        db: &mut PgConnection,
        to: IssueState,
        blame: Blame,
    ) -> sqlx::Result<Entry> {
        changed(store::go_back(db, self.id, self.issue.state, to, blame).await?)?;
        self.entry(&WentBack::new(to, blame))
    }
}
