use std::collections::BTreeSet;

use api::{changes::Covered, maps::MapDifference};
use kernel::{
    ids::{DocumentId, GoalId, IssueId, PersonId, RunId},
    issues::{Builder, IssueState, Title},
    products::ProductName,
    reasons::Reason,
    repos::Repo,
    steps::Blame,
};
use sqlx::{PgExecutor, types::Json};

use super::Issue;
use crate::{
    columns::{LoginColumn, ProductColumn, RepoColumn, TitleColumn},
    context::Reader,
    documents::VersionNumber,
    keys::{Key as _, KeyColumn},
    numbers::{GoalNumber, IssueNumber},
    pages::Slice,
};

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
    pub(super) repos: Vec<RepoColumn>,
    pub(super) map_change: Option<Json<Vec<MapDifference>>>,
    pub(super) map_owners: Vec<KeyColumn>,
    pub(super) builder: BuilderColumn,
    pub(super) setup: Option<VersionNumber>,
}

/// What a person or an agent reads about a planned change.
pub(crate) struct Planned {
    pub(crate) number: IssueNumber,
    pub(crate) title: Title,
    pub(super) attempt: i32,
    pub(super) owner: KeyColumn,
    pub(super) goal: Option<KeyColumn>,
    pub(crate) covers: Json<Vec<Covered>>,
    pub(crate) map_change: Option<Json<Vec<MapDifference>>>,
    pub(super) map_owners: Vec<KeyColumn>,
    pub(super) setup: Option<VersionNumber>,
}

pub(super) struct PlanColumns<'a> {
    pub(super) covers: &'a [Covered],
    pub(super) repos: Vec<&'a Repo>,
    pub(super) map_change: Option<&'a [MapDifference]>,
}

pub(super) async fn find(
    db: impl PgExecutor<'_>,
    reader: Reader,
    number: IssueNumber,
) -> sqlx::Result<Option<Issue>> {
    sqlx::query_as!(
        Issue,
        r#"select issue.id as "id: KeyColumn", issue.number as "number: IssueNumber",
            issue.product as "product: ProductColumn", title as "title: TitleColumn",
            state as "state: StateColumn", login as "owner: LoginColumn",
            goal.number as "goal?: GoalNumber"
        from issue
        join person on person.id = issue.owner_id
        left join goal on goal.id = goal_id
        where issue.number = $1 and role_in($2, issue.product) is not null"#,
        number.get(),
        reader.person().uuid(),
    )
    .fetch_optional(db)
    .await
}

/// The issues that put one of these commits on main, and that this person can see.
pub(super) async fn that_landed(
    db: impl PgExecutor<'_>,
    reader: Reader,
    repo: &Repo,
    commits: &[&str],
) -> sqlx::Result<Vec<Issue>> {
    sqlx::query_as!(
        Issue,
        r#"select issue.id as "id: KeyColumn", issue.number as "number: IssueNumber",
            issue.product as "product: ProductColumn", title as "title: TitleColumn",
            state as "state: StateColumn", login as "owner: LoginColumn",
            goal.number as "goal?: GoalNumber"
        from issue
        join person on person.id = issue.owner_id
        left join goal on goal.id = goal_id
        where role_in($1, issue.product) is not null and issue.id in (
            select issue_id from run where repo = $2 and landed_commit = any($3)
        )"#,
        reader.person().uuid(),
        repo.as_str(),
        commits as _,
    )
    .fetch_all(db)
    .await
}

pub(crate) struct Found {
    pub(crate) id: IssueId,
    pub(crate) product: ProductName,
}

/// For every caller, so check what they may do. Keeps the plan as it is until the end of the
/// transaction.
pub(crate) async fn find_by_number(
    db: impl PgExecutor<'_>,
    number: IssueNumber,
) -> sqlx::Result<Option<Found>> {
    let row = sqlx::query!(
        r#"select id as "id: KeyColumn", product as "product: ProductColumn"
        from issue where number = $1 for share"#,
        number.get(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Found {
        id: row.id.into(),
        product: row.product.into(),
    }))
}

pub(crate) async fn planned(db: impl PgExecutor<'_>, issue: IssueId) -> sqlx::Result<Planned> {
    sqlx::query_as!(
        Planned,
        r#"select number as "number: IssueNumber", title as "title: TitleColumn", attempt,
            owner_id as "owner: KeyColumn", goal_id as "goal: KeyColumn",
            covers as "covers: Json<Vec<Covered>>",
            map_change as "map_change: Json<Vec<MapDifference>>",
            map_owners as "map_owners: Vec<KeyColumn>",
            setup_version as "setup: VersionNumber"
        from issue where id = $1"#,
        issue.uuid(),
    )
    .fetch_one(db)
    .await
}

/// The state of the issue that this run belongs to, if this person can see it.
pub(crate) async fn state_around(
    db: impl PgExecutor<'_>,
    reader: Reader,
    run: RunId,
) -> sqlx::Result<Option<IssueState>> {
    let state = sqlx::query_scalar!(
        r#"select state as "state: StateColumn" from issue
        where id = (select issue_id from run where id = $1) and role_in($2, product) is not null"#,
        run.uuid(),
        reader.person().uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(state.map(IssueState::from))
}

/// From new to old.
pub(super) async fn list(
    db: impl PgExecutor<'_>,
    reader: Reader,
    goal: Option<GoalNumber>,
    slice: &Slice<IssueNumber>,
) -> sqlx::Result<Vec<Issue>> {
    sqlx::query_as!(
        Issue,
        r#"select issue.id as "id: KeyColumn", issue.number as "number: IssueNumber",
            issue.product as "product: ProductColumn", title as "title: TitleColumn",
            state as "state: StateColumn", login as "owner: LoginColumn",
            goal.number as "goal?: GoalNumber"
        from issue
        join person on person.id = issue.owner_id
        left join goal on goal.id = goal_id
        where ($1::integer is null or issue.number < $1)
            and role_in($3, issue.product) is not null
            and ($4::integer is null or goal.number = $4)
        order by issue.number desc
        limit $2"#,
        slice.after.map(IssueNumber::get),
        slice.rows(),
        reader.person().uuid(),
        goal.map(GoalNumber::get),
    )
    .fetch_all(db)
    .await
}

/// Those of these issues that are open and that the reader may read, from old to new.
pub(super) async fn open_of(
    db: impl PgExecutor<'_>,
    issues: &[IssueId],
    reader: Reader,
) -> sqlx::Result<Vec<Issue>> {
    sqlx::query_as!(
        Issue,
        r#"select issue.id as "id: KeyColumn", issue.number as "number: IssueNumber",
            issue.product as "product: ProductColumn", title as "title: TitleColumn",
            state as "state: StateColumn", login as "owner: LoginColumn",
            goal.number as "goal?: GoalNumber"
        from issue
        join person on person.id = issue.owner_id
        left join goal on goal.id = goal_id
        where state <> 'closed'
            and role_in($1, issue.product) is not null
            and issue.id = any($2)
        order by issue.number"#,
        reader.person().uuid(),
        &issues.iter().map(|issue| issue.uuid()).collect::<Vec<_>>(),
    )
    .fetch_all(db)
    .await
}

pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    document: DocumentId,
    product: &ProductName,
    title: &Title,
    owner: PersonId,
    goal: Option<GoalId>,
) -> sqlx::Result<Issue> {
    sqlx::query_as!(
        Issue,
        r#"with created as (
            insert into issue (id, product, title, state, owner_id, goal_id)
            values ($1, $2, $3, 'plan', $4, $5)
            returning id, number, product, title, state, owner_id, goal_id
        )
        select created.id as "id: KeyColumn", created.number as "number: IssueNumber",
            created.product as "product: ProductColumn", title as "title: TitleColumn",
            state as "state: StateColumn", login as "owner: LoginColumn",
            goal.number as "goal?: GoalNumber"
        from created
        join person on person.id = created.owner_id
        left join goal on goal.id = goal_id"#,
        document.uuid(),
        product.as_str(),
        title.as_str(),
        owner.uuid(),
        goal.map(GoalId::uuid),
    )
    .fetch_one(db)
    .await
}

pub(super) async fn lock(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    number: IssueNumber,
) -> sqlx::Result<Option<Row>> {
    sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", state as "state: StateColumn", attempt, failures,
            returns, owner_id as "owner: KeyColumn", goal_id as "goal: KeyColumn",
            covers as "covers: Json<Vec<Covered>>", repos as "repos: Vec<RepoColumn>",
            map_change as "map_change: Json<Vec<MapDifference>>",
            map_owners as "map_owners: Vec<KeyColumn>",
            builder as "builder: BuilderColumn", setup_version as "setup: VersionNumber"
        from issue where product = $1 and number = $2 for no key update"#,
        product.as_str(),
        number.get(),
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
    reason: &Reason,
) -> sqlx::Result<bool> {
    let dropped = sqlx::query!(
        "update issue set state = 'closed', dropped_because = $2
        where id = $1 and state <> 'closed'",
        issue.uuid(),
        reason.as_str(),
    )
    .execute(db)
    .await?;
    Ok(dropped.rows_affected() == 1)
}

/// Whether this person still owned the issue.
pub(super) async fn give_to(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    from: PersonId,
    to: PersonId,
) -> sqlx::Result<bool> {
    let given = sqlx::query!(
        "update issue set owner_id = $3 where id = $1 and owner_id = $2",
        issue.uuid(),
        from.uuid(),
        to.uuid(),
    )
    .execute(db)
    .await?;
    Ok(given.rows_affected() == 1)
}

/// The issues of a product for which core may have something to do, from old to new. Also
/// a closed one, until its runs have ended and none of the `seen` runs belongs to it.
pub(crate) async fn in_progress(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    seen: impl Iterator<Item = RunId> + Send,
) -> sqlx::Result<Vec<(IssueId, IssueNumber)>> {
    let seen: Vec<_> = seen.map(RunId::uuid).collect();
    let rows = sqlx::query!(
        r#"select id as "id: KeyColumn", number as "number: IssueNumber" from issue
        where product = $1 and (
            state <> 'closed'
            or exists(
                select from run
                where issue_id = issue.id and (status <> 'ended' or run.id = any($2))
            )
        )
        order by number"#,
        product.as_str(),
        &seen,
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| (row.id.into(), row.number))
        .collect())
}

pub(super) async fn drop_reason(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Option<String>> {
    sqlx::query_scalar!(
        "select dropped_because from issue where id = $1",
        issue.uuid(),
    )
    .fetch_one(db)
    .await
}

/// Who answers for the issue. None once it is closed.
pub(crate) async fn open_owner(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Option<PersonId>> {
    let owner = sqlx::query_scalar!(
        r#"select owner_id as "owner: KeyColumn" from issue
        where id = $1 and state <> 'closed'"#,
        issue.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(owner.map(PersonId::from))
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

/// What decides whether an issue can get another setup.
pub(super) struct SetupRow {
    pub(super) id: KeyColumn,
    pub(super) product: ProductColumn,
    pub(super) state: StateColumn,
    pub(super) owner: KeyColumn,
    pub(super) setup: Option<VersionNumber>,
}

pub(super) async fn lock_setup(
    db: impl PgExecutor<'_>,
    number: IssueNumber,
) -> sqlx::Result<Option<SetupRow>> {
    sqlx::query_as!(
        SetupRow,
        r#"select id as "id: KeyColumn", product as "product: ProductColumn",
            state as "state: StateColumn", owner_id as "owner: KeyColumn",
            setup_version as "setup: VersionNumber"
        from issue where number = $1 for no key update"#,
        number.get(),
    )
    .fetch_optional(db)
    .await
}

/// Whether the issue had the setup `from`.
pub(super) async fn set_setup(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    from: Option<VersionNumber>,
    to: VersionNumber,
) -> sqlx::Result<bool> {
    let set = sqlx::query!(
        "update issue set setup_version = $3
        where id = $1 and setup_version is not distinct from $2",
        issue.uuid(),
        from.map(VersionNumber::get),
        to.get(),
    )
    .execute(db)
    .await?;
    Ok(set.rows_affected() == 1)
}

/// The goal stays the same until the end of the transaction.
pub(super) async fn lock_goal(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Option<GoalId>> {
    sqlx::query_scalar!(
        r#"select goal_id as "goal: KeyColumn" from issue where id = $1 for no key update"#,
        issue.uuid(),
    )
    .fetch_one(db)
    .await
    .map(|goal| goal.map(GoalId::from))
}

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn plan(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    plan: &PlanColumns<'_>,
) -> sqlx::Result<IssueNumber> {
    let repos: Vec<_> = plan
        .repos
        .iter()
        .map(|repo| repo.as_str().to_owned())
        .collect();
    sqlx::query_scalar!(
        r#"update issue set covers = $2, repos = $3, map_change = $4
        where id = $1 returning number as "number: IssueNumber""#,
        issue.uuid(),
        Json(plan.covers) as Json<&[Covered]>,
        &repos,
        plan.map_change.map(Json) as Option<Json<&[MapDifference]>>,
    )
    .fetch_one(db)
    .await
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
    number: IssueNumber,
) -> sqlx::Result<bool> {
    let blocked = sqlx::query!(
        "insert into issue_blocker (issue_id, blocker_id)
        select $1, id from issue where product = $2 and number = $3 and id <> $1
        on conflict (issue_id, blocker_id) do update set blocker_id = excluded.blocker_id",
        issue.uuid(),
        product.as_str(),
        number.get(),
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
