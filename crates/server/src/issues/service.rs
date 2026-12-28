use kernel::{
    actors::CannotAnswer,
    issues::{IssueState, Title},
    products::ProductName,
    reasons::Reason,
    steps::{self, Blame},
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    Advanced, Created, Dropped, Issue, WentBack,
    saved::{Saved, lock},
    store,
};
use crate::{
    context::Context,
    history::{Entry, Subject, changed},
    keys::Key as _,
    numbers::IssueNumber,
    pages::Slice,
    products::Product,
    wire::issue_state,
};

/// What a caller can do with issues.
#[derive(Clone, Debug)]
pub struct Issues(Context);

#[derive(Debug, Error)]
pub enum DropError {
    #[error("issue {0} does not exist in this product")]
    NotFound(IssueNumber),
    #[error(transparent)]
    NotAllowed(#[from] CannotAnswer),
    #[error("a part of this issue is on main or on its way there, or it is closed")]
    TooLate,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Debug, Error)]
pub(crate) enum IssueError {
    #[error("issue {0} does not exist")]
    NotFound(IssueNumber),
    #[error("a run cannot own an issue")]
    NoOwner,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Issues {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Issues {
    pub(crate) async fn get(&self, number: IssueNumber) -> Result<Issue, IssueError> {
        store::find(self.0.pool(), number)
            .await?
            .ok_or(IssueError::NotFound(number))
    }

    pub(crate) async fn list(&self, slice: &Slice<IssueNumber>) -> Result<Vec<Issue>, IssueError> {
        Ok(store::list(self.0.pool(), slice).await?)
    }

    /// Whoever creates an issue owns it, so somebody always answers its questions.
    pub(crate) async fn create(
        &self,
        product: &ProductName,
        title: &Title,
    ) -> Result<Issue, IssueError> {
        let owner = self.0.caller().person().ok_or(IssueError::NoOwner)?;
        let mut change = self.0.begin().await?;
        let issue = store::insert(change.connection(), product, title, owner).await?;
        let created = Created {
            id: issue.id.uuid(),
        };
        let entry = Entry::new(product, Subject::Issue(issue.number), &created)?;
        change.record(entry).save().await?;
        Ok(issue)
    }

    /// Closes an issue that nobody wants any more. Core stops its runs afterwards.
    ///
    /// # Errors
    ///
    /// Returns an error when an agent could have asked for it, or when it is too late.
    pub async fn drop(
        &self,
        product: &Product,
        number: IssueNumber,
        reason: &Reason,
    ) -> Result<(), DropError> {
        self.0.caller().answers()?;
        let mut change = self.0.begin().await?;
        let db = change.connection();
        let saved = lock(db, product, number)
            .await?
            .ok_or(DropError::NotFound(number))?;
        if !steps::can_be_dropped(&saved.issue) {
            return Err(DropError::TooLate);
        }
        changed(store::drop(db, saved.id, reason).await?)?;
        let entry = Entry::new(&saved.product, Subject::Issue(number), &Dropped)?;
        change.record(entry).save().await?;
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
        let advanced = Advanced {
            to: issue_state(to),
        };
        Entry::new(&self.product, Subject::Issue(self.number), &advanced)
    }

    /// Begins the next attempt.
    pub(crate) async fn go_back(
        &self,
        db: &mut PgConnection,
        to: IssueState,
        blame: Blame,
    ) -> sqlx::Result<Entry> {
        changed(store::go_back(db, self.id, self.issue.state, to, blame).await?)?;
        let went_back = WentBack {
            to: issue_state(to),
            failed: blame == Blame::Build,
        };
        Entry::new(&self.product, Subject::Issue(self.number), &went_back)
    }
}
