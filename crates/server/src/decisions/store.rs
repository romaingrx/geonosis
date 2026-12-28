use std::collections::BTreeSet;

use kernel::{
    approvals::{Answer, Answered, Version},
    ids::{DecisionId, GoalId, IssueId, PersonId, RunId},
    products::ProductName,
    reasons::Reason,
};
use serde::Serialize;
use sqlx::{PgConnection, PgExecutor, types::Json};

use super::{Choice, questions::NewQuestion};
use crate::{
    columns::ProductColumn,
    keys::{Key as _, KeyColumn},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, sqlx::Type)]
#[sqlx(type_name = "decision_subject", rename_all = "snake_case")]
#[serde(rename_all = "snake_case")]
pub(super) enum SubjectColumn {
    Goal,
    MapChange,
    Merge,
    Access,
    Question,
    Pause,
    Trust,
}

/// What people said about one issue, from old to new.
#[derive(Default)]
pub(crate) struct Answers {
    pub(crate) goal: Vec<Answered>,
    pub(crate) map: Vec<Answered>,
    pub(crate) merge: Vec<Answered>,
    /// A question about the issue is open.
    pub(crate) undecided: bool,
    pub(crate) retried: BTreeSet<RunId>,
}

pub(super) struct Open {
    pub(super) product: ProductName,
    pub(super) subject: SubjectColumn,
    pub(super) issue: Option<IssueId>,
    pub(super) version: Version,
    pub(super) choices: Vec<Choice>,
}

pub(crate) async fn answers(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    goal: Option<GoalId>,
) -> sqlx::Result<Answers> {
    let rows = sqlx::query!(
        r#"select subject as "subject: SubjectColumn", run_id as "run: KeyColumn",
            asked_id as "asked: KeyColumn", version, answer as "answer: Choice"
        from decision where issue_id = $1 or (subject = 'goal' and goal_id = $2)
        order by answered_at, id"#,
        issue.uuid(),
        goal.map(GoalId::uuid),
    )
    .fetch_all(db)
    .await?;
    let mut answers = Answers::default();
    for row in rows {
        let approvals = match row.subject {
            SubjectColumn::Goal => &mut answers.goal,
            SubjectColumn::MapChange => &mut answers.map,
            SubjectColumn::Merge => &mut answers.merge,
            SubjectColumn::Question | SubjectColumn::Access => {
                let helps = row.subject == SubjectColumn::Question;
                match (row.answer, row.run) {
                    (None, _) => answers.undecided = true,
                    (Some(answer), Some(run)) if helps || answer == Choice::yes() => {
                        answers.retried.insert(run.into());
                    }
                    (Some(_), _) => {}
                }
                continue;
            }
            SubjectColumn::Pause | SubjectColumn::Trust => continue,
        };
        let answer = match row.answer {
            Some(answer) if answer == Choice::yes() => Answer::Yes,
            Some(_) => Answer::No,
            None => continue,
        };
        // Postgres saves no approval without the person who was asked.
        if let Some(owner) = row.asked {
            approvals.push(Answered {
                owner: owner.into(),
                version: Version::new(row.version),
                answer,
            });
        }
    }
    Ok(answers)
}

/// The newest answer counts.
pub(crate) async fn is_paused(
    db: impl PgExecutor<'_>,
    product: &ProductName,
) -> sqlx::Result<bool> {
    let newest = sqlx::query_scalar!(
        r#"select answer as "answer!: Choice" from decision
        where product = $1 and subject = 'pause' and answer is not null
        order by answered_at desc, id desc limit 1"#,
        product.as_str(),
    )
    .fetch_optional(db)
    .await?;
    Ok(newest == Some(Choice::yes()))
}

/// None when this person has the same question already.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    new: &NewQuestion<'_>,
    asked: PersonId,
) -> sqlx::Result<Option<DecisionId>> {
    let id = sqlx::query_scalar!(
        "insert into decision
            (product, subject, goal_id, issue_id, run_id, version, question, options, asked_id)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        on conflict do nothing
        returning id",
        new.product.as_str(),
        new.about.subject() as SubjectColumn,
        new.about.goal().map(GoalId::uuid),
        new.about.issue().map(IssueId::uuid),
        new.about.run().map(RunId::uuid),
        new.version.as_str(),
        new.text,
        Json(&new.choices) as Json<&Vec<Choice>>,
        asked.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(id.map(DecisionId::from_uuid))
}

/// Locks the issue or the goal before the decision about it, as everything that writes both
/// does. So core never asks again while the answer is being saved.
pub(super) async fn lock(
    db: &mut PgConnection,
    decision: DecisionId,
) -> sqlx::Result<Option<Open>> {
    sqlx::query!(
        "select id from issue where id = (select issue_id from decision where id = $1)
        for no key update",
        decision.uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    sqlx::query!(
        "select id from goal where id = (select goal_id from decision where id = $1)
        for no key update",
        decision.uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    let row = sqlx::query!(
        r#"select product as "product: ProductColumn", subject as "subject: SubjectColumn",
            issue_id as "issue: KeyColumn", version, options as "options: Json<Vec<Choice>>"
        from decision where id = $1 and answer is null for no key update"#,
        decision.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Open {
        product: row.product.into(),
        subject: row.subject,
        issue: row.issue.map(IssueId::from),
        version: Version::new(row.version),
        choices: row.options.0,
    }))
}

pub(super) async fn exists(db: impl PgExecutor<'_>, decision: DecisionId) -> sqlx::Result<bool> {
    sqlx::query_scalar!(
        r#"select exists(select from decision where id = $1) as "exists!""#,
        decision.uuid(),
    )
    .fetch_one(db)
    .await
}

/// Whether the question was still open.
pub(super) async fn answer(
    db: impl PgExecutor<'_>,
    decision: DecisionId,
    person: PersonId,
    choice: &Choice,
    reason: &Reason,
) -> sqlx::Result<bool> {
    let answered = sqlx::query!(
        "update decision set answer = $2, reason = $3, answered_by = 'person',
            answered_person_id = $4, answered_at = clock_timestamp()
        where id = $1 and answer is null",
        decision.uuid(),
        choice.as_str(),
        reason.as_str(),
        person.uuid(),
    )
    .execute(db)
    .await?;
    Ok(answered.rows_affected() == 1)
}
