use api::comments::CommentPart;
use kernel::{
    authorization::{Action, Denied, Resource},
    comments::Remark,
    ids::{CommentId, DocumentId, IssueId},
};
use thiserror::Error;

use super::{
    Comment, CommentFact, NamedPart, Parts, Reply, State,
    parts::NamedWords,
    store::{self, Locked},
};
use crate::{
    context::Context,
    decisions, documents,
    goals::{self, Goal},
    history::{Authorized, Change, Entry, changed},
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
    #[error("this document does not exist")]
    UnknownDocument,
    #[error("this comment does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("this part is not here, or it changed after you read it")]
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
        let questions = decisions::from_runs(change.connection(), issue.id).await?;
        if !Parts::of_issue(&planned, goal.as_ref(), &runs, &questions).has(about.part()) {
            return Err(CommentError::Outdated);
        }
        insert(change, Some(issue.id), about.part(), goal.as_ref(), remark).await
    }

    /// Saves what a person says about words of any version, because another one can be saved
    /// while they write.
    pub(super) async fn write_on(
        &self,
        document: DocumentId,
        words: &NamedWords,
        remark: &Remark,
    ) -> Result<Comment, CommentError> {
        let mut change = self.0.begin().await?;
        let head = documents::lock(change.connection(), document).await?;
        let head = head.ok_or(CommentError::UnknownDocument)?;
        let change = change
            .authorize(Action::WriteComment, Resource::product(&head.product))
            .await
            .map_err(|error| error.or_hidden(CommentError::UnknownDocument))?;
        let about = words
            .of(document, head.kind)
            .filter(|_| head.has(words.version))
            .ok_or(CommentError::Outdated)?;
        insert(change, None, &about, None, remark).await
    }

    /// From old to new, also those that are resolved.
    pub(super) async fn of_document(
        &self,
        document: DocumentId,
    ) -> Result<Vec<Comment>, CommentError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        if !documents::is_visible(&mut *db, reader, document).await? {
            return Err(CommentError::UnknownDocument);
        }
        let comments = store::of_document(&mut db, document).await?;
        Ok(comments.into_values().collect())
    }

    /// Saves the reply and leaves the comment in this state, or saves nothing.
    pub(super) async fn reply(
        &self,
        comment: CommentId,
        remark: &Remark,
        then: State,
    ) -> Result<Reply, CommentError> {
        let (mut change, found) = self.lock(comment, Action::WriteComment).await?;
        let person = change.person();
        let reply = store::reply(change.connection(), comment, person, remark).await?;
        let replied = CommentFact::Replied { reply: reply.id };
        let replied = Entry::new(&found.product, comment, &replied)?;
        let moved = set(&mut change, comment, &found, then).await?;
        let recorded = change.record(replied);
        match moved {
            Some(moved) => recorded.and(moved),
            None => recorded,
        }
        .save()
        .await?;
        Ok(reply)
    }

    /// Agents read only open comments. Doing it again changes nothing.
    pub(super) async fn set(&self, comment: CommentId, state: State) -> Result<(), CommentError> {
        let (mut change, found) = self.lock(comment, Action::ResolveComment).await?;
        if let Some(moved) = set(&mut change, comment, &found, state).await? {
            change.record(moved).save().await?;
        }
        Ok(())
    }

    async fn lock(
        &self,
        comment: CommentId,
        action: Action,
    ) -> Result<(Change<Authorized>, Locked), CommentError> {
        let mut change = self.0.begin().await?;
        let found = store::lock(change.connection(), comment).await?;
        let found = found.ok_or(CommentError::NotFound)?;
        let change = change
            .authorize(action, Resource::new(&found.product, found.issue))
            .await
            .map_err(|error| error.or_hidden(CommentError::NotFound))?;
        Ok((change, found))
    }
}

async fn insert(
    mut change: Change<Authorized>,
    issue: Option<IssueId>,
    about: &CommentPart,
    goal: Option<&Goal>,
    remark: &Remark,
) -> Result<Comment, CommentError> {
    let person = change.person();
    let comment = store::insert(change.connection(), issue, about, goal, person, remark).await?;
    let written = Entry::new(change.product(), comment.id, &CommentFact::Written)?;
    change.record(written).save().await?;
    Ok(comment)
}

/// None when it is in this state already.
async fn set(
    change: &mut Change<Authorized>,
    comment: CommentId,
    found: &Locked,
    state: State,
) -> Result<Option<Entry>, CommentError> {
    if found.state == state {
        return Ok(None);
    }
    change.require(Action::ResolveComment)?;
    let (resolved_by, fact) = match state {
        State::Open => (None, CommentFact::Reopened),
        State::Resolved => (Some(change.person()), CommentFact::Resolved),
    };
    changed(store::set_resolved(change.connection(), comment, resolved_by).await?)?;
    Ok(Some(Entry::new(&found.product, comment, &fact)?))
}
