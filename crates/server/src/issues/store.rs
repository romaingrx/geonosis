use kernel::issues::{IssueState, Title};
use sqlx::PgExecutor;

pub(super) struct Issue {
    pub(super) number: i32,
    pub(super) title: String,
    pub(super) state: IssueState,
}

pub(super) async fn find(db: impl PgExecutor<'_>, number: i32) -> sqlx::Result<Option<Issue>> {
    sqlx::query_as!(
        Issue,
        r#"select number, title, state as "state: StateColumn" from issue where number = $1"#,
        number,
    )
    .fetch_optional(db)
    .await
}

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    title: &Title,
    state: IssueState,
) -> sqlx::Result<Issue> {
    sqlx::query_as!(
        Issue,
        r#"insert into issue (title, state) values ($1, $2)
        returning number, title, state as "state: StateColumn""#,
        title.as_str(),
        StateColumn::from(state) as StateColumn,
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
