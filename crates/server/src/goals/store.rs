use api::goals::{Criterion, GoalText, Horizon};
use kernel::{
    ids::{GoalId, PersonId},
    products::ProductName,
};
use sqlx::{PgExecutor, types::Json};

use super::Goal;
use crate::keys::{Key as _, KeyColumn};

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "horizon", rename_all = "snake_case")]
enum HorizonColumn {
    Now,
    Next,
    Later,
}

struct Row {
    id: KeyColumn,
    number: i32,
    product: String,
    owner_id: KeyColumn,
    edit: i32,
    outcome: String,
    why: String,
    horizon: HorizonColumn,
    interface: String,
    criteria: Json<Vec<Criterion>>,
}

impl From<Row> for Goal {
    fn from(row: Row) -> Self {
        Self {
            id: row.id.into(),
            number: row.number,
            product: row.product,
            owner: row.owner_id.into(),
            edit: row.edit,
            text: GoalText {
                outcome: row.outcome,
                why: row.why,
                horizon: match row.horizon {
                    HorizonColumn::Now => Horizon::Now,
                    HorizonColumn::Next => Horizon::Next,
                    HorizonColumn::Later => Horizon::Later,
                },
                interface: row.interface,
                criteria: row.criteria.0,
            },
        }
    }
}

impl From<Horizon> for HorizonColumn {
    fn from(horizon: Horizon) -> Self {
        match horizon {
            Horizon::Now => Self::Now,
            Horizon::Next => Self::Next,
            Horizon::Later => Self::Later,
        }
    }
}

/// Keeps the goal as it is until the end of the transaction.
pub(crate) async fn find(db: impl PgExecutor<'_>, goal: GoalId) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", number, product, owner_id as "owner_id: KeyColumn",
            edit, outcome, why, horizon as "horizon: HorizonColumn", interface,
            criteria as "criteria: Json<Vec<Criterion>>"
        from goal where id = $1 for share"#,
        goal.uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(Goal::from))
}

/// Keeps the goal as it is until the end of the transaction.
pub(crate) async fn find_by_number(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    number: i32,
) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", number, product, owner_id as "owner_id: KeyColumn",
            edit, outcome, why, horizon as "horizon: HorizonColumn", interface,
            criteria as "criteria: Json<Vec<Criterion>>"
        from goal where product = $1 and number = $2 for share"#,
        product.as_str(),
        number,
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(Goal::from))
}

pub(super) async fn lock(db: impl PgExecutor<'_>, number: i32) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", number, product, owner_id as "owner_id: KeyColumn",
            edit, outcome, why, horizon as "horizon: HorizonColumn", interface,
            criteria as "criteria: Json<Vec<Criterion>>"
        from goal where number = $1 for no key update"#,
        number,
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(Goal::from))
}

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    owner: PersonId,
    text: &GoalText,
) -> sqlx::Result<Goal> {
    let row = sqlx::query_as!(
        Row,
        r#"insert into goal (product, owner_id, outcome, why, horizon, interface, criteria)
        values ($1, $2, $3, $4, $5, $6, $7)
        returning id as "id: KeyColumn", number, product, owner_id as "owner_id: KeyColumn",
            edit, outcome, why, horizon as "horizon: HorizonColumn", interface,
            criteria as "criteria: Json<Vec<Criterion>>""#,
        product.as_str(),
        owner.uuid(),
        text.outcome,
        text.why,
        HorizonColumn::from(text.horizon) as HorizonColumn,
        text.interface,
        Json(&text.criteria) as Json<&Vec<Criterion>>,
    )
    .fetch_one(db)
    .await?;
    Ok(row.into())
}

/// Writes nothing when `edit` is not the newest one.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn update(
    db: impl PgExecutor<'_>,
    goal: GoalId,
    edit: i32,
    text: &GoalText,
) -> sqlx::Result<Option<i32>> {
    sqlx::query_scalar!(
        "update goal set edit = edit + 1, outcome = $3, why = $4, horizon = $5, interface = $6,
            criteria = $7
        where id = $1 and edit = $2
        returning edit",
        goal.uuid(),
        edit,
        text.outcome,
        text.why,
        HorizonColumn::from(text.horizon) as HorizonColumn,
        text.interface,
        Json(&text.criteria) as Json<&Vec<Criterion>>,
    )
    .fetch_optional(db)
    .await
}
