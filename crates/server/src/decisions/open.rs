//! The questions that wait for a person, without what they need to answer them.

use api::{decisions::OpenDecision, issues::Issue, times::Timestamp};
use kernel::ids::{DecisionId, GoalId, IssueId, PersonId};
use sqlx::PgExecutor;

use super::{
    needed::Needed,
    store::{self, AskedRow},
};
use crate::{context::Reader, keys::Key as _};

/// What an issue and its goal still ask the reader, from old to new.
pub(crate) async fn open(
    db: impl PgExecutor<'_>,
    reader: Reader,
    id: IssueId,
    goal: Option<GoalId>,
    needed: &Needed,
    issue: &Issue,
) -> sqlx::Result<Vec<OpenDecision>> {
    let rows = store::asked(db, id, goal).await?;
    Ok(rows
        .into_iter()
        .filter(|row| PersonId::from(row.asked_id) == reader.person() && needed.includes(row))
        .map(|row| row.open(issue.clone()))
        .collect())
}

impl AskedRow {
    fn open(self, issue: Issue) -> OpenDecision {
        OpenDecision {
            id: DecisionId::from(self.id).uuid(),
            topic: self.subject.into(),
            question: self.question,
            goal: self.goal,
            issue,
            asked_at: Timestamp(self.asked_at),
        }
    }
}
