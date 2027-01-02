//! The questions about an issue, as people see them.

use api::{
    commits::PartDifference,
    decisions::{Answer, Answerer, Asker, Decision, DecisionState, DecisionSubject, FailedChecks},
    products as product_wire,
    runs::{RunResult, Verdict},
    times::Timestamp,
};
use kernel::{
    approvals::Version,
    authorization::{Action, Resource},
    ids::{DecisionId, GoalId, RunId},
    issues::IssueState,
    products::ProductName,
    runs::{Run, build_of},
};
use sqlx::{PgConnection, PgExecutor, types::Json};

use super::{
    Choice,
    needed::Needed,
    store::{self, AskedRow, SubjectColumn},
};
use crate::{
    authorization::person_may,
    context::Reader,
    keys::Key as _,
    runs::{About, titles_of_build},
    wire,
};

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
            let code = code(&mut *db, &row, runs).await?;
            decisions.push(row.decision(about.state, found, code)?);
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

/// The parts that a question about a merge covers.
async fn code(
    db: impl PgExecutor<'_>,
    row: &AskedRow,
    runs: &[Run],
) -> sqlx::Result<Vec<PartDifference>> {
    if row.subject != SubjectColumn::Merge {
        return Ok(Vec::new());
    }
    let Some(built) = build_of(runs, &Version::new(row.version.clone())) else {
        return Ok(Vec::new());
    };
    let titles = titles_of_build(db, built.run.id).await?;
    Ok(wire::differences(&built.change, titles))
}

impl AskedRow {
    fn decision(
        self,
        state: IssueState,
        found: Option<FailedChecks>,
        code: Vec<PartDifference>,
    ) -> sqlx::Result<Decision> {
        let subject = self.subject(found, code)?;
        let reason = self
            .reason
            .map(|reason| self.subject.shown(reason, self.run, state));
        Ok(Decision {
            id: DecisionId::from(self.id).uuid(),
            subject,
            product: product_wire::ProductName(ProductName::from(self.product).as_str().to_owned()),
            version: self.version,
            question: self.question,
            input: self.input.0,
            state: match (self.answer, self.answered_by, self.answered_at) {
                (Some(option), Some(login), Some(at)) => DecisionState::Answered {
                    asked: Some(self.asked),
                    answer: Answer {
                        option: Choice::from(option).0,
                        reason,
                        // Postgres lets nobody else answer for a person.
                        by: Answerer::Person { login },
                        at: Timestamp(at),
                    },
                },
                (None, None, None) => DecisionState::Open { asked: self.asked },
                _ => return Err(sqlx::Error::Decode("an answer is not whole".into())),
            },
        })
    }

    fn subject(
        &self,
        found: Option<FailedChecks>,
        code: Vec<PartDifference>,
    ) -> sqlx::Result<DecisionSubject> {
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
                code,
            },
            SubjectColumn::Access => DecisionSubject::Access { run: named(run)? },
            SubjectColumn::Question => DecisionSubject::Question {
                issue: self.issue,
                asker: if self.from_run {
                    Asker::Run { run: named(run)? }
                } else {
                    Asker::Core { run }
                },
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
