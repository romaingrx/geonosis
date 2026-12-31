//! The questions about an issue, as people see them.

use api::{
    commits::RepoDifference,
    decisions::{Answer, Answerer, Decision, DecisionState, DecisionSubject, FailedChecks},
    products as product_wire,
    runs::{RunResult, Verdict},
};
use kernel::{
    authorization::{Action, Resource},
    ids::{DecisionId, GoalId, RunId},
    issues::IssueState,
    products::ProductName,
    runs::Run,
};
use sqlx::{PgConnection, PgExecutor, types::Json};

use super::{
    needed::Needed,
    store::{self, AskedRow, SubjectColumn},
};
use crate::{authorization::person_may, context::Reader, keys::Key as _, runs::About, wire};

/// What people were asked about this issue, its runs and its goal, from old to new. Nobody
/// takes a question back, so one that waits for nobody any more is left out.
pub(crate) async fn details(
    db: &mut PgConnection,
    reader: Reader,
    about: &About<'_>,
    goal: Option<GoalId>,
    needed: &Needed,
    runs: &[Run],
) -> sqlx::Result<Vec<Decision>> {
    let rows = store::asked(&mut *db, about.issue, goal).await?;
    let mut decisions = Vec::new();
    for row in rows {
        if row.answer.is_some() || needed.includes(&row) {
            let found = found(&mut *db, reader, about, &row).await?;
            decisions.push(row.decision(about.state, found, runs)?);
        }
    }
    Ok(decisions)
}

/// Only who can answer now reads it, because everybody else could build next.
async fn found(
    db: impl PgExecutor<'_>,
    reader: Reader,
    about: &About<'_>,
    row: &AskedRow,
) -> sqlx::Result<Option<FailedChecks>> {
    if row.subject != SubjectColumn::FailedCheck || row.answer.is_some() {
        return Ok(None);
    }
    let action = Action::AnswerDecision {
        asked: Some(row.asked_id.into()),
    };
    let resource = Resource::new(about.product, Some(about.issue));
    let may_answer = person_may(db, reader.person(), action, &resource).await?;
    Ok(may_answer.then(|| FailedChecks {
        names: row.report.iter().flat_map(failed).collect(),
        summary: row.summary.clone(),
    }))
}

impl AskedRow {
    fn decision(
        self,
        state: IssueState,
        found: Option<FailedChecks>,
        runs: &[Run],
    ) -> sqlx::Result<Decision> {
        let shows_reason = self.subject.shows_reason(self.run, state);
        Ok(Decision {
            id: DecisionId::from(self.id).uuid(),
            subject: self.subject(found, runs)?,
            product: product_wire::ProductName(ProductName::from(self.product).as_str().to_owned()),
            version: self.version,
            question: self.question,
            options: self.options.0.into_iter().map(|option| option.0).collect(),
            state: match (self.answer, self.reason, self.answered_by, self.answered_at) {
                (Some(option), Some(reason), Some(login), Some(at)) => DecisionState::Answered {
                    asked: Some(self.asked),
                    answer: Answer {
                        option: option.0,
                        reason: shows_reason.then_some(reason),
                        // Postgres lets nobody else answer for a person.
                        by: Answerer::Person { login },
                        at,
                    },
                },
                (None, None, None, None) => DecisionState::Open { asked: self.asked },
                _ => return Err(sqlx::Error::Decode("an answer is not whole".into())),
            },
        })
    }

    fn subject(&self, found: Option<FailedChecks>, runs: &[Run]) -> sqlx::Result<DecisionSubject> {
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
                code: merged(runs, &self.version),
            },
            SubjectColumn::Access => DecisionSubject::Access { run: named(run)? },
            SubjectColumn::Question => DecisionSubject::Question {
                issue: self.issue,
                run,
            },
            SubjectColumn::FailedCheck => DecisionSubject::FailedCheck {
                issue: named(self.issue)?,
                run: named(run)?,
                found,
            },
            SubjectColumn::Pause => DecisionSubject::Pause,
            SubjectColumn::Trust => DecisionSubject::Trust,
        })
    }
}

/// The code that this version of a merge names.
fn merged(runs: &[Run], version: &str) -> Vec<RepoDifference> {
    runs.iter()
        .filter_map(Run::change)
        .rfind(|change| change.version().as_str() == version)
        .map_or_default(|change| wire::differences(&change))
}

/// The names of the hidden checks that failed.
fn failed(report: &Json<RunResult>) -> Vec<String> {
    let RunResult::Checked { results, .. } = &report.0 else {
        return Vec::new();
    };
    let failed = results
        .iter()
        .filter(|check| check.verdict == Verdict::Failed);
    failed.map(|check| check.name.clone()).collect()
}

/// Postgres refuses a decision without its object.
pub(super) fn named<T>(object: Option<T>) -> sqlx::Result<T> {
    object.ok_or_else(|| sqlx::Error::Decode("a decision names no object".into()))
}
