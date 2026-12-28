use kernel::{
    ids::PersonId,
    issues::{IssueState, Title},
    products::ProductName,
};
use sqlx::PgExecutor;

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

#[derive(sqlx::Type)]
#[sqlx(type_name = "issue_state", rename_all = "snake_case")]
enum StateColumn {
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
