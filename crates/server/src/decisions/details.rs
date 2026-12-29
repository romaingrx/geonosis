//! The questions about an issue, as people see them.

use api::{
    decisions::{Answer, Answerer, Decision, DecisionState, DecisionSubject},
    products as product_wire,
};
use kernel::{
    gates::Unapproved,
    ids::{DecisionId, GoalId, IssueId, RunId},
    products::ProductName,
};
use sqlx::PgExecutor;

use super::store::{self, AskedRow, SubjectColumn};
use crate::keys::Key as _;

/// What people were asked about this issue, its runs and its goal, from old to new. Nobody
/// takes a question back, so one that waits for nobody any more is left out.
pub(crate) async fn details(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    goal: Option<GoalId>,
    needed: &Needed,
) -> sqlx::Result<Vec<Decision>> {
    store::asked(db, issue, goal)
        .await?
        .into_iter()
        .filter(|row| row.answer.is_some() || needed.includes(row))
        .map(Decision::try_from)
        .collect()
}

/// The answers that an issue can still use.
pub(crate) enum Needed {
    /// It is closed.
    Nothing,
    /// Any help, and a yes to what each approval is about now.
    Yes(Vec<Unapproved>),
}

impl Needed {
    fn includes(&self, row: &AskedRow) -> bool {
        let Self::Yes(approvals) = self else {
            return false;
        };
        let is_wanted = || {
            approvals.iter().any(|wanted| {
                SubjectColumn::from(wanted.approval) == row.subject
                    && wanted.version.as_str() == row.version
                    && wanted.owners.contains(&row.asked_id.into())
            })
        };
        match row.subject {
            SubjectColumn::Goal | SubjectColumn::MapChange | SubjectColumn::Merge => is_wanted(),
            SubjectColumn::Access
            | SubjectColumn::Question
            | SubjectColumn::Pause
            | SubjectColumn::Trust => true,
        }
    }
}

impl TryFrom<AskedRow> for Decision {
    type Error = sqlx::Error;

    fn try_from(row: AskedRow) -> sqlx::Result<Self> {
        Ok(Self {
            id: DecisionId::from(row.id).uuid(),
            subject: row.subject()?,
            product: product_wire::ProductName(ProductName::from(row.product).as_str().to_owned()),
            version: row.version,
            question: row.question,
            options: row.options.0.into_iter().map(|option| option.0).collect(),
            state: match (row.answer, row.reason, row.answered_by, row.answered_at) {
                (Some(option), Some(reason), Some(login), Some(at)) => DecisionState::Answered {
                    asked: Some(row.asked),
                    answer: Answer {
                        option: option.0,
                        reason,
                        // Postgres lets nobody else answer for a person.
                        by: Answerer::Person { login },
                        at,
                    },
                },
                (None, None, None, None) => DecisionState::Open { asked: row.asked },
                _ => return Err(sqlx::Error::Decode("an answer is not whole".into())),
            },
        })
    }
}

impl AskedRow {
    fn subject(&self) -> sqlx::Result<DecisionSubject> {
        let run = self.run.map(|run| RunId::from(run).uuid());
        Ok(match self.subject {
            SubjectColumn::Goal => DecisionSubject::Goal {
                goal: named(self.goal)?,
            },
            SubjectColumn::MapChange => DecisionSubject::MapChange {
                issue: named(self.issue)?,
            },
            SubjectColumn::Merge => DecisionSubject::Merge {
                issue: named(self.issue)?,
            },
            SubjectColumn::Access => DecisionSubject::Access { run: named(run)? },
            SubjectColumn::Question => DecisionSubject::Question {
                issue: self.issue,
                run,
            },
            SubjectColumn::Pause => DecisionSubject::Pause,
            SubjectColumn::Trust => DecisionSubject::Trust,
        })
    }
}

/// Postgres refuses a decision without its object.
fn named<T>(object: Option<T>) -> sqlx::Result<T> {
    object.ok_or_else(|| sqlx::Error::Decode("a decision names no object".into()))
}
