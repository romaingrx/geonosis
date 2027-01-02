use std::collections::BTreeMap;

use api::{
    decisions::{AnswerReason, Input, Topic},
    runs::RunResult,
};
use kernel::{
    approvals::Version,
    gates::Approval,
    ids::{DecisionId, GoalId, IssueId, PersonId, RunId},
    issues::IssueState,
    products::ProductName,
    reasons::Reason,
};
use sqlx::{PgConnection, PgExecutor, types::Json};
use time::OffsetDateTime;

use super::{
    Choice,
    questions::{CHECKS_ARE_WRONG, NewQuestion},
};
use crate::{
    columns::{ChoiceColumn, LoginColumn, ProductColumn},
    keys::{Key as _, KeyColumn},
    people::Login,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, sqlx::Type)]
#[sqlx(type_name = "decision_subject", rename_all = "snake_case")]
pub(super) enum SubjectColumn {
    Goal,
    MapChange,
    Merge,
    Access,
    Question,
    FailedCheck,
    Pause,
    Trust,
}

impl SubjectColumn {
    pub(super) fn needs_reason(self, choice: &Choice) -> bool {
        match self {
            Self::Goal | Self::MapChange | Self::Merge | Self::Access | Self::Trust => {
                *choice != Choice::yes()
            }
            Self::Question | Self::FailedCheck | Self::Pause => true,
        }
    }

    /// The owner is asked to go on right after a hidden check failed too often. That question
    /// names no run.
    pub(super) fn shown(
        self,
        reason: String,
        run: Option<KeyColumn>,
        state: IssueState,
    ) -> AnswerReason {
        let is_about_checks =
            self == Self::FailedCheck || (self == Self::Question && run.is_none());
        if is_about_checks && !state.shows_hidden_checks() {
            AnswerReason::Hidden
        } else {
            AnswerReason::Shown { text: reason }
        }
    }
}

impl From<Approval> for SubjectColumn {
    fn from(approval: Approval) -> Self {
        match approval {
            Approval::Goal => Self::Goal,
            Approval::MapChange => Self::MapChange,
            Approval::Merge => Self::Merge,
        }
    }
}

impl From<SubjectColumn> for Topic {
    fn from(column: SubjectColumn) -> Self {
        match column {
            SubjectColumn::Goal => Self::Goal,
            SubjectColumn::MapChange => Self::MapChange,
            SubjectColumn::Merge => Self::Merge,
            SubjectColumn::Access => Self::Access,
            SubjectColumn::Question => Self::Question,
            SubjectColumn::FailedCheck => Self::FailedCheck,
            SubjectColumn::Pause => Self::Pause,
            SubjectColumn::Trust => Self::Trust,
        }
    }
}

/// What somebody read, and what they said.
pub(crate) struct Words {
    pub(crate) question: String,
    pub(crate) answer: Option<(Choice, Option<AnswerReason>)>,
}

/// What an earlier run of the same job asked, and what a person said.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Earlier {
    /// The run that asked.
    pub run: RunId,
    pub question: String,
    /// What the run that asked had done when it ended. None when core ended it.
    pub summary: Option<String>,
    pub answer: Choice,
    pub reason: Option<String>,
}

/// One question about an issue or its goal, and what somebody said.
pub(super) struct AnswerRow {
    pub(super) subject: SubjectColumn,
    pub(super) run: Option<KeyColumn>,
    pub(super) asked: Option<KeyColumn>,
    pub(super) version: String,
    pub(super) answer: Option<ChoiceColumn>,
}

/// A question for a person, with the names that people use.
pub(super) struct AskedRow {
    pub(super) id: KeyColumn,
    pub(super) product: ProductColumn,
    pub(super) subject: SubjectColumn,
    pub(super) goal: Option<i32>,
    pub(super) issue: Option<i32>,
    pub(super) run: Option<KeyColumn>,
    pub(super) from_run: bool,
    pub(super) report: Option<Json<RunResult>>,
    pub(super) summary: Option<String>,
    pub(super) version: String,
    pub(super) question: String,
    pub(super) input: Json<Input>,
    pub(super) asked_id: KeyColumn,
    pub(super) asked: String,
    pub(super) asked_at: OffsetDateTime,
    pub(super) answer: Option<ChoiceColumn>,
    pub(super) reason: Option<String>,
    pub(super) answered_by: Option<String>,
    pub(super) answered_at: Option<OffsetDateTime>,
}

pub(super) struct Asked {
    pub(super) product: ProductName,
    pub(super) person: Option<PersonId>,
    pub(super) subject: SubjectColumn,
    pub(super) issue: Option<IssueId>,
    pub(super) version: Version,
    pub(super) input: Input,
    pub(super) is_open: bool,
    /// A run asked it, not core.
    pub(super) is_from_run: bool,
}

/// From old to new.
pub(super) async fn answers(
    db: impl PgExecutor<'_>,
    issue: Option<IssueId>,
    goal: Option<GoalId>,
) -> sqlx::Result<Vec<AnswerRow>> {
    sqlx::query_as!(
        AnswerRow,
        r#"select subject as "subject: SubjectColumn", run_id as "run: KeyColumn",
            asked_id as "asked: KeyColumn", version, answer as "answer: ChoiceColumn"
        from decision where issue_id = $1 or (subject = 'goal' and goal_id = $2)
        order by answered_at, id"#,
        issue.map(IssueId::uuid),
        goal.map(GoalId::uuid),
    )
    .fetch_all(db)
    .await
}

/// From old to new.
pub(super) async fn asked(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    goal: Option<GoalId>,
) -> sqlx::Result<Vec<AskedRow>> {
    sqlx::query_as!(
        AskedRow,
        r#"select decision.id as "id: KeyColumn", decision.product as "product: ProductColumn",
            subject as "subject: SubjectColumn", goal.number as "goal?",
            issue.number as "issue?", run_id as "run: KeyColumn",
            from_run, run.report as "report: Json<RunResult>", run.summary as "summary?", version, question,
            decision.input as "input: Json<Input>", asked_id as "asked_id!: KeyColumn", asked.login as asked,
            uuid_extract_timestamp(decision.id) as "asked_at!",
            answer as "answer: ChoiceColumn", reason, answerer.login as "answered_by?", answered_at
        from decision
        join person asked on asked.id = asked_id
        left join person answerer on answerer.id = answered_by
        left join goal on goal.id = decision.goal_id
        left join issue on issue.id = decision.issue_id
        left join run on run.id = run_id
        where decision.issue_id = $1
            or run_id in (select id from run where issue_id = $1)
            or (subject = 'goal' and decision.goal_id = $2)
        order by decision.id"#,
        issue.uuid(),
        goal.map(GoalId::uuid),
    )
    .fetch_all(db)
    .await
}

/// The issues that [`asked`] has an open question of this person for.
pub(crate) async fn asking(
    db: impl PgExecutor<'_>,
    person: PersonId,
) -> sqlx::Result<Vec<IssueId>> {
    let ids = sqlx::query_scalar!(
        r#"select distinct issue.id as "id: KeyColumn"
        from decision
        left join run on run.id = run_id
        join issue on issue.id in (decision.issue_id, run.issue_id)
            or (subject = 'goal' and issue.goal_id = decision.goal_id)
        where asked_id = $1 and answer is null"#,
        person.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(ids.into_iter().map(IssueId::from).collect())
}

/// Everything that was asked about this issue or one of its runs. A question about its goal
/// belongs to the goal.
pub(crate) async fn of_issue(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    state: IssueState,
) -> sqlx::Result<BTreeMap<DecisionId, Words>> {
    let rows = sqlx::query!(
        r#"select id as "id: KeyColumn", subject as "subject: SubjectColumn",
            run_id as "run: KeyColumn", question, answer as "answer: ChoiceColumn", reason
        from decision
        where issue_id = $1 or run_id in (select id from run where issue_id = $1)"#,
        issue.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| {
            let shown = |reason| row.subject.shown(reason, row.run, state);
            let reason = row.reason.map(shown);
            let words = Words {
                question: row.question,
                answer: row.answer.map(|choice| (Choice::from(choice), reason)),
            };
            (row.id.into(), words)
        })
        .collect())
}

/// Counts earlier attempts too, so that nobody is asked the same thing twice.
///
/// # Errors
///
/// Returns an error when the database fails.
pub async fn earlier(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<Vec<Earlier>> {
    sqlx::query_as!(
        Earlier,
        r#"select asker.id as "run: KeyColumn", question, asker.summary, answer as "answer!: ChoiceColumn",
            reason
        from run
        join run asker on asker.issue_id = run.issue_id and asker.job = run.job
            and asker.id < run.id
        join decision on decision.run_id = asker.id and from_run and answer is not null
        where run.id = $1
        order by asker.id, decision.id"#,
        run.uuid(),
    )
    .fetch_all(db)
    .await
}

pub(super) async fn count_from_run(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<i64> {
    let count = sqlx::query_scalar!(
        r#"select count(*) as "count!" from decision where run_id = $1 and from_run"#,
        run.uuid(),
    );
    count.fetch_one(db).await
}

/// What the runs of this issue asked, also when somebody answered.
pub(crate) async fn from_runs(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Vec<DecisionId>> {
    let ids = sqlx::query_scalar!(
        r#"select id as "id: KeyColumn" from decision where issue_id = $1 and from_run"#,
        issue.uuid(),
    );
    let ids = ids.fetch_all(db).await?;
    Ok(ids.into_iter().map(DecisionId::from).collect())
}

/// What this question about a merge of this issue covers.
pub(crate) async fn merge_version(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    decision: DecisionId,
) -> sqlx::Result<Option<Version>> {
    let version = sqlx::query_scalar!(
        "select version from decision where id = $1 and issue_id = $2 and subject = 'merge'",
        decision.uuid(),
        issue.uuid(),
    );
    Ok(version.fetch_optional(db).await?.map(Version::new))
}

/// Somebody who said yes to a merge.
pub(crate) struct MergeYes {
    pub(crate) issue: IssueId,
    pub(crate) version: Version,
    pub(crate) person: Login,
    pub(crate) at: OffsetDateTime,
}

/// From old to new.
pub(crate) async fn merge_approvals(
    db: impl PgExecutor<'_>,
    issues: &[IssueId],
) -> sqlx::Result<Vec<MergeYes>> {
    let issues: Vec<_> = issues.iter().map(|issue| issue.uuid()).collect();
    let rows = sqlx::query!(
        r#"select issue_id as "issue!: KeyColumn", version, login as "person: LoginColumn",
            max(answered_at) as "at!"
        from decision join person on person.id = answered_by
        where issue_id = any($1) and subject = 'merge' and answer = 'yes'
        group by issue_id, version, login
        order by max(answered_at), login"#,
        &issues,
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| MergeYes {
            issue: row.issue.into(),
            version: Version::new(row.version),
            person: row.person.into(),
            at: row.at,
        })
        .collect())
}

/// Why somebody said no to the merge of this version.
pub(crate) async fn merge_refusal(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    version: &Version,
) -> sqlx::Result<String> {
    let reason = sqlx::query_scalar!(
        r#"select reason as "reason!" from decision
        where issue_id = $1 and subject = 'merge' and version = $2 and answer <> 'yes'
        order by answered_at desc, id desc limit 1"#,
        issue.uuid(),
        version.as_str(),
    );
    reason.fetch_one(db).await
}

pub(crate) struct MapRefusal {
    /// See [`api::maps::version`].
    pub(crate) version: String,
    pub(crate) reason: String,
}

/// From old to new.
pub(crate) async fn map_refusals(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Vec<MapRefusal>> {
    let refusals = sqlx::query_as!(
        MapRefusal,
        r#"select version, reason as "reason!" from decision
        where issue_id = $1 and subject = 'map_change' and answer <> 'yes'
        order by answered_at, id"#,
        issue.uuid(),
    );
    refusals.fetch_all(db).await
}

/// Only the author of the hidden checks may read them. From old to new.
pub(crate) async fn checks_refusals(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Vec<String>> {
    let refusals = sqlx::query_scalar!(
        r#"select reason as "reason!" from decision
        where issue_id = $1 and subject = 'failed_check' and answer = $2
        order by answered_at, id"#,
        issue.uuid(),
        CHECKS_ARE_WRONG,
    );
    refusals.fetch_all(db).await
}

/// The newest answer counts.
pub(crate) async fn is_paused(
    db: impl PgExecutor<'_>,
    product: &ProductName,
) -> sqlx::Result<bool> {
    let newest = sqlx::query_scalar!(
        r#"select answer as "answer!: ChoiceColumn" from decision
        where product = $1 and subject = 'pause' and answer is not null
        order by answered_at desc, id desc limit 1"#,
        product.as_str(),
    )
    .fetch_optional(db)
    .await?;
    Ok(newest.map(Choice::from) == Some(Choice::yes()))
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
            (product, subject, goal_id, issue_id, run_id, from_run, version, question, input,
            asked_id)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        on conflict do nothing
        returning id",
        new.product.as_str(),
        new.about.subject() as SubjectColumn,
        new.about.goal().map(GoalId::uuid),
        new.about.issue().map(IssueId::uuid),
        new.about.run().map(RunId::uuid),
        new.about.is_from_run(),
        new.version.as_str(),
        new.text,
        Json(&new.input) as Json<&Input>,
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
) -> sqlx::Result<Option<Asked>> {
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
            issue_id as "issue: KeyColumn", asked_id as "asked: KeyColumn", version,
            input as "input: Json<Input>", answer is null as "is_open!", from_run
        from decision where id = $1 for no key update"#,
        decision.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Asked {
        product: row.product.into(),
        person: row.asked.map(PersonId::from),
        subject: row.subject,
        issue: row.issue.map(IssueId::from),
        version: Version::new(row.version),
        input: row.input.0,
        is_open: row.is_open,
        is_from_run: row.from_run,
    }))
}

/// Whether the question was still open.
pub(super) async fn answer(
    db: impl PgExecutor<'_>,
    decision: DecisionId,
    person: PersonId,
    choice: &Choice,
    reason: Option<&Reason>,
) -> sqlx::Result<bool> {
    let answered = sqlx::query!(
        "update decision set answer = $2, reason = $3, answered_by = $4,
            answered_by_kind = 'person', answered_at = clock_timestamp()
        where id = $1 and answer is null",
        decision.uuid(),
        choice.as_str(),
        reason.map(Reason::as_str),
        person.uuid(),
    )
    .execute(db)
    .await?;
    Ok(answered.rows_affected() == 1)
}

/// The open questions about runs that `from` was asked now go to `to`.
pub(super) async fn reassign(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    from: PersonId,
    to: PersonId,
) -> sqlx::Result<Vec<DecisionId>> {
    let ids = sqlx::query_scalar!(
        r#"update decision set asked_id = $3
        where issue_id = $1 and asked_id = $2 and answer is null
            and subject in ('question', 'failed_check')
        returning id as "id: KeyColumn""#,
        issue.uuid(),
        from.uuid(),
        to.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(ids.into_iter().map(DecisionId::from).collect())
}
