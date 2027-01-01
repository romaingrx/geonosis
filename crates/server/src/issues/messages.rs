//! What happened to an issue, as its next builder reads it.

use sqlx::PgExecutor;

use super::IssueFact;
use crate::{
    history::{self, Message, Subject as _},
    numbers::IssueNumber,
};

/// From old to new, since the last attempt was over. What came before says nothing about the
/// next one.
pub(crate) async fn waiting(
    db: impl PgExecutor<'_>,
    issue: IssueNumber,
) -> sqlx::Result<Vec<Message>> {
    let mut waiting = Vec::new();
    for fact in history::facts(db, issue).await? {
        if matches!(fact, IssueFact::WentBack { .. }) {
            waiting.clear();
        }
        waiting.extend(IssueNumber::told(&fact));
    }
    Ok(waiting)
}
