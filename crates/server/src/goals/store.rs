use api::goals::{Criterion, GoalText, Horizon};
use kernel::{
    ids::{GoalId, PersonId},
    products::ProductName,
};
use sqlx::{PgExecutor, types::Json};

use super::{EditNumber, Goal, Words};
use crate::{
    columns::ProductColumn,
    keys::{Key as _, KeyColumn},
    numbers::GoalNumber,
};

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "horizon", rename_all = "snake_case")]
enum HorizonColumn {
    Now,
    Next,
    Later,
}

struct Row {
    id: KeyColumn,
    number: GoalNumber,
    product: ProductName,
    owner_id: KeyColumn,
    edit: EditNumber,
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
        r#"select id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            edit as "edit: EditNumber", outcome, why, horizon as "horizon: HorizonColumn", interface,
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
    number: GoalNumber,
) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            edit as "edit: EditNumber", outcome, why, horizon as "horizon: HorizonColumn", interface,
            criteria as "criteria: Json<Vec<Criterion>>"
        from goal where product = $1 and number = $2 for share"#,
        product.as_str(),
        number.get(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(Goal::from))
}

pub(super) async fn lock(
    db: impl PgExecutor<'_>,
    number: GoalNumber,
) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            edit as "edit: EditNumber", outcome, why, horizon as "horizon: HorizonColumn", interface,
            criteria as "criteria: Json<Vec<Criterion>>"
        from goal where number = $1 for no key update"#,
        number.get(),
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
    words: &Words,
) -> sqlx::Result<Goal> {
    let text = words.text();
    let row = sqlx::query_as!(
        Row,
        r#"insert into goal (product, owner_id, outcome, why, horizon, interface, criteria)
        values ($1, $2, $3, $4, $5, $6, $7)
        returning id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            edit as "edit: EditNumber", outcome, why, horizon as "horizon: HorizonColumn", interface,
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
    edit: EditNumber,
    words: &Words,
) -> sqlx::Result<Option<EditNumber>> {
    let text = words.text();
    sqlx::query_scalar!(
        r#"update goal set edit = edit + 1, outcome = $3, why = $4, horizon = $5, interface = $6,
            criteria = $7
        where id = $1 and edit = $2
        returning edit as "edit: EditNumber""#,
        goal.uuid(),
        edit.get(),
        text.outcome,
        text.why,
        HorizonColumn::from(text.horizon) as HorizonColumn,
        text.interface,
        Json(&text.criteria) as Json<&Vec<Criterion>>,
    )
    .fetch_optional(db)
    .await
}
