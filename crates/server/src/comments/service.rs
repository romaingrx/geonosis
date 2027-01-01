use kernel::{
    authorization::{Action, Denied, Resource},
    comments::Remark,
    ids::CommentId,
};
use thiserror::Error;

use super::{Comment, CommentFact, NamedPart, Parts, store};
use crate::{
    context::Context,
    goals,
    history::{Entry, changed},
    issues,
    numbers::IssueNumber,
    runs,
};

/// What a caller can do with comments.
#[derive(Clone, Debug)]
pub struct Comments(Context);

#[derive(Debug, Error)]
pub enum CommentError {
    #[error("issue {0} does not exist")]
    UnknownIssue(IssueNumber),
    #[error("this comment does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("the issue does not have this part, or it changed after you read it")]
    Outdated,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Comments {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Comments {
    /// Saves what a person says about a part that the issue has now.
    pub(super) async fn write(
        &self,
        number: IssueNumber,
        about: &NamedPart,
        remark: &Remark,
    ) -> Result<Comment, CommentError> {
        let hidden = || CommentError::UnknownIssue(number);
        let mut change = self.0.begin().await?;
        let db = change.connection();
        let issue = issues::find_by_number(&mut *db, number).await?;
        let issue = issue.ok_or_else(hidden)?;
        let planned = issues::planned(&mut *db, issue.id).await?;
        let goal = match planned.goal() {
            Some(goal) => goals::find(db, goal).await?,
            None => None,
        };
        let mut change = change
            .authorize(
                Action::WriteComment,
                Resource::issue(&issue.product, issue.id),
            )
            .await
            .map_err(|error| error.or_hidden(hidden()))?;
        let runs = runs::of_issue(change.connection(), issue.id).await?;
        if !Parts::of_issue(&planned, goal.as_ref(), &runs).has(about.part()) {
            return Err(CommentError::Outdated);
        }
        let person = change.person();
        let connection = change.connection();
        let comment = store::insert(
            connection,
            issue.id,
            about.part(),
            goal.as_ref(),
            person,
            remark,
        )
        .await?;
        let written = Entry::new(&issue.product, comment.id, &CommentFact::Written)?;
        change.record(written).save().await?;
        Ok(comment)
    }

    /// From now on no agent reads it. Doing it again changes nothing.
    pub(super) async fn resolve(&self, comment: CommentId) -> Result<(), CommentError> {
        let mut change = self.0.begin().await?;
        let found = store::lock(change.connection(), comment).await?;
        let found = found.ok_or(CommentError::NotFound)?;
        let mut change = change
            .authorize(
                Action::ResolveComment,
                Resource::issue(&found.product, found.issue),
            )
            .await
            .map_err(|error| error.or_hidden(CommentError::NotFound))?;
        if !found.is_open {
            return Ok(());
        }
        changed(store::resolve(change.connection(), comment).await?)?;
        let resolved = Entry::new(&found.product, comment, &CommentFact::Resolved)?;
        change.record(resolved).save().await?;
        Ok(())
    }
}
