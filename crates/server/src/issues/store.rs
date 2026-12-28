use std::collections::BTreeSet;

use api::{changes::Covered, maps::MapDifference};
use kernel::{
    gates::Builder,
    ids::{GoalId, IssueId, PersonId},
    issues::{IssueState, Title},
    products::ProductName,
    steps::Blame,
};
use sqlx::{PgExecutor, types::Json};
use uuid::Uuid;

use super::Issue;
use crate::{
    keys::{Key as _, KeyColumn},
    pages::Slice,
};

pub(super) struct NewIssue<'a> {
    pub(super) product: &'a ProductName,
    pub(super) title: &'a Title,
    pub(super) owner: PersonId,
}

/// Everything that the kernel needs to know from the table `issue`.
pub(super) struct Row {
    pub(super) id: KeyColumn,
    pub(super) state: StateColumn,
    pub(super) attempt: i32,
    pub(super) failures: i32,
    pub(super) returns: i32,
    pub(super) owner: KeyColumn,
    pub(super) goal: Option<KeyColumn>,
    pub(super) covers: Json<Vec<Covered>>,
    pub(super) repos: Vec<String>,
    pub(super) map_change: Option<Json<Vec<MapDifference>>>,
    pub(super) map_owners: Vec<Uuid>,
    pub(super) builder: BuilderColumn,
}

pub(super) struct Planned<'a> {
    pub(super) goal: Option<GoalId>,
    pub(super) covers: &'a [Covered],
    pub(super) repos: Vec<String>,
    pub(super) map_change: Option<&'a [MapDifference]>,
}

pub(super) async fn find(db: impl PgExecutor<'_>, number: i32) -> sqlx::Result<Option<Issue>> {
    sqlx::query_as!(
        Issue,
        r#"select issue.id as "id: KeyColumn", issue.number, issue.product, title,
            state as "state: StateColumn", login as owner, goal.number as "goal?"
        from issue
        join person on person.id = issue.owner_id
        left join goal on goal.id = goal_id
        where issue.number = $1"#,
        number,
    )
    .fetch_optional(db)
    .await
}

/// From new to old.
pub(super) async fn list(db: impl PgExecutor<'_>, slice: &Slice<i32>) -> sqlx::Result<Vec<Issue>> {
    sqlx::query_as!(
        Issue,
        r#"select issue.id as "id: KeyColumn", issue.number, issue.product, title,
            state as "state: StateColumn", login as owner, goal.number as "goal?"
        from issue
        join person on person.id = issue.owner_id
        left join goal on goal.id = goal_id
        where $1::integer is null or issue.number < $1
        order by issue.number desc
        limit $2"#,
        slice.after,
        slice.rows(),
    )
    .fetch_all(db)
    .await
}

pub(super) async fn insert(db: impl PgExecutor<'_>, new: &NewIssue<'_>) -> sqlx::Result<Issue> {
    sqlx::query_as!(
        Issue,
        r#"with created as (
            insert into issue (product, title, state, owner_id) values ($1, $2, 'plan', $3)
            returning id, number, product, title, state, owner_id
        )
        select created.id as "id: KeyColumn", number, product, title,
            state as "state: StateColumn", login as owner, null::integer as goal
        from created join person on person.id = owner_id"#,
        new.product.as_str(),
        new.title.as_str(),
        new.owner.uuid(),
    )
    .fetch_one(db)
    .await
}

pub(super) async fn lock(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    number: i32,
) -> sqlx::Result<Option<Row>> {
    sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", state as "state: StateColumn", attempt, failures,
            returns, owner_id as "owner: KeyColumn", goal_id as "goal: KeyColumn",
            covers as "covers: Json<Vec<Covered>>", repos,
            map_change as "map_change: Json<Vec<MapDifference>>", map_owners,
            builder as "builder: BuilderColumn"
        from issue where product = $1 and number = $2 for no key update"#,
        product.as_str(),
        number,
    )
    .fetch_optional(db)
    .await
}

pub(super) async fn open_blockers(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<BTreeSet<IssueId>> {
    let ids = sqlx::query_scalar!(
        r#"select blocker_id as "id: KeyColumn" from issue_blocker
        join issue on issue.id = blocker_id
        where issue_id = $1 and state <> 'closed'"#,
        issue.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(ids.into_iter().map(IssueId::from).collect())
}

/// Whether the issue was still in the state `from`.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn advance(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    from: IssueState,
    to: IssueState,
) -> sqlx::Result<bool> {
    let moved = sqlx::query!(
        "update issue set state = $3 where id = $1 and state = $2",
        issue.uuid(),
        StateColumn::from(from) as StateColumn,
        StateColumn::from(to) as StateColumn,
    )
    .execute(db)
    .await?;
    Ok(moved.rows_affected() == 1)
}

/// Whether the issue was still in the state `from`.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn go_back(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    from: IssueState,
    to: IssueState,
    blame: Blame,
) -> sqlx::Result<bool> {
    let failed = match blame {
        Blame::Build => 1,
        Blame::Nobody => 0,
    };
    let moved = sqlx::query!(
        "update issue set state = $3, attempt = attempt + 1, returns = returns + 1,
            failures = failures + $4
        where id = $1 and state = $2",
        issue.uuid(),
        StateColumn::from(from) as StateColumn,
        StateColumn::from(to) as StateColumn,
        failed,
    )
    .execute(db)
    .await?;
    Ok(moved.rows_affected() == 1)
}

/// Whether the issue was still open.
pub(super) async fn drop(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    reason: &str,
) -> sqlx::Result<bool> {
    let dropped = sqlx::query!(
        "update issue set state = 'closed', dropped_because = $2
        where id = $1 and state <> 'closed'",
        issue.uuid(),
        reason,
    )
    .execute(db)
    .await?;
    Ok(dropped.rows_affected() == 1)
}

/// Both counts start again when a person has looked at the issue.
pub(crate) async fn forget_failures(db: impl PgExecutor<'_>, issue: IssueId) -> sqlx::Result<()> {
    sqlx::query!(
        "update issue set failures = 0, returns = 0 where id = $1",
        issue.uuid(),
    )
    .execute(db)
    .await?;
    Ok(())
}

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn plan(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    planned: &Planned<'_>,
) -> sqlx::Result<()> {
    sqlx::query!(
        "update issue set goal_id = $2, covers = $3, repos = $4, map_change = $5 where id = $1",
        issue.uuid(),
        planned.goal.map(GoalId::uuid),
        Json(planned.covers) as Json<&[Covered]>,
        &planned.repos,
        planned.map_change.map(Json) as Option<Json<&[MapDifference]>>,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// Two plans at once could each miss that the other one waits for it. So one plan of a
/// product at a time says what its issue waits for.
pub(super) async fn lock_blockers(
    db: impl PgExecutor<'_>,
    product: &ProductName,
) -> sqlx::Result<()> {
    sqlx::query!(
        "select pg_advisory_xact_lock(hashtext('blockers'), hashtext($1))",
        product.as_str(),
    )
    .execute(db)
    .await?;
    Ok(())
}

pub(super) async fn clear_blockers(db: impl PgExecutor<'_>, issue: IssueId) -> sqlx::Result<()> {
    sqlx::query!(
        "delete from issue_blocker where issue_id = $1",
        issue.uuid()
    )
    .execute(db)
    .await?;
    Ok(())
}

/// Whether the product has an issue with this number.
pub(super) async fn block(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    product: &ProductName,
    number: i32,
) -> sqlx::Result<bool> {
    let blocked = sqlx::query!(
        "insert into issue_blocker (issue_id, blocker_id)
        select $1, id from issue where product = $2 and number = $3 and id <> $1
        on conflict (issue_id, blocker_id) do update set blocker_id = excluded.blocker_id",
        issue.uuid(),
        product.as_str(),
        number,
    )
    .execute(db)
    .await?;
    Ok(blocked.rows_affected() == 1)
}

pub(super) async fn waits_for_itself(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<bool> {
    sqlx::query_scalar!(
        r#"with recursive waits_for (id) as (
            select blocker_id from issue_blocker where issue_id = $1
            union
            select blocker_id from issue_blocker join waits_for on issue_id = id
        )
        select exists(select from waits_for where id = $1) as "exists!""#,
        issue.uuid(),
    )
    .fetch_one(db)
    .await
}

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "builder", rename_all = "snake_case")]
pub(super) enum BuilderColumn {
    Factory,
    Claim,
}

impl From<BuilderColumn> for Builder {
    fn from(builder: BuilderColumn) -> Self {
        match builder {
            BuilderColumn::Factory => Self::Factory,
            BuilderColumn::Claim => Self::Claim,
        }
    }
}

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "issue_state", rename_all = "snake_case")]
pub(super) enum StateColumn {
    Plan,
    Build,
    Prove,
    Ship,
    Closed,
}

impl From<StateColumn> for IssueState {
    fn from(state: StateColumn) -> Self {
        match state {
            StateColumn::Plan => Self::Plan,
            StateColumn::Build => Self::Build,
            StateColumn::Prove => Self::Prove,
            StateColumn::Ship => Self::Ship,
            StateColumn::Closed => Self::Closed,
        }
    }
}

impl From<IssueState> for StateColumn {
    fn from(state: IssueState) -> Self {
        match state {
            IssueState::Plan => Self::Plan,
            IssueState::Build => Self::Build,
            IssueState::Prove => Self::Prove,
            IssueState::Ship => Self::Ship,
            IssueState::Closed => Self::Closed,
        }
    }
}
