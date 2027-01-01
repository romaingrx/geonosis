use api::goals::{Criterion, GoalText, Horizon};
use kernel::{
    ids::{GoalId, PersonId},
    products::ProductName,
};
use sqlx::{PgConnection, PgExecutor, types::Json};

use super::{EditNumber, Goal, Words};
use crate::{
    columns::{LoginColumn, ProductColumn},
    context::Reader,
    keys::{Key as _, KeyColumn},
    numbers::GoalNumber,
    people::Login,
};

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "horizon", rename_all = "snake_case")]
enum HorizonColumn {
    Now,
    Next,
    Later,
}

/// A goal without its words.
struct Row {
    id: KeyColumn,
    number: GoalNumber,
    product: ProductName,
    owner_id: KeyColumn,
    login: Login,
    edit: EditNumber,
}

struct WordsRow {
    outcome: String,
    why: String,
    horizon: HorizonColumn,
    interface: String,
    criteria: Json<Vec<Criterion>>,
}

impl Row {
    fn with(self, text: GoalText) -> Goal {
        Goal {
            id: self.id.into(),
            number: self.number,
            product: self.product,
            owner: self.owner_id.into(),
            owner_login: self.login,
            edit: self.edit,
            text,
        }
    }
}

impl From<WordsRow> for GoalText {
    fn from(row: WordsRow) -> Self {
        Self {
            outcome: row.outcome,
            why: row.why,
            horizon: match row.horizon {
                HorizonColumn::Now => Horizon::Now,
                HorizonColumn::Next => Horizon::Next,
                HorizonColumn::Later => Horizon::Later,
            },
            interface: row.interface,
            criteria: row.criteria.0,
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

/// For a page. The goal can change right afterwards.
pub(crate) async fn read(db: &mut PgConnection, goal: GoalId) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select goal.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn", edit as "edit: EditNumber"
        from goal join person on person.id = owner_id
        where goal.id = $1"#,
        goal.uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    with_words(db, row).await
}

pub(super) async fn find_for(
    db: &mut PgConnection,
    reader: Reader,
    number: GoalNumber,
) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select goal.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn", edit as "edit: EditNumber"
        from goal join person on person.id = owner_id
        where number = $1 and role_in($2, product) is not null"#,
        number.get(),
        reader.person().uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    with_words(db, row).await
}

/// Keeps the goal as it is until the end of the transaction.
pub(crate) async fn find(db: &mut PgConnection, goal: GoalId) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select goal.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn", edit as "edit: EditNumber"
        from goal join person on person.id = owner_id
        where goal.id = $1 for share of goal"#,
        goal.uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    with_words(db, row).await
}

/// Keeps the goal as it is until the end of the transaction.
pub(crate) async fn find_by_number(
    db: &mut PgConnection,
    product: &ProductName,
    number: GoalNumber,
) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select goal.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn", edit as "edit: EditNumber"
        from goal join person on person.id = owner_id
        where product = $1 and number = $2 for share of goal"#,
        product.as_str(),
        number.get(),
    )
    .fetch_optional(&mut *db)
    .await?;
    with_words(db, row).await
}

pub(super) async fn lock(db: &mut PgConnection, number: GoalNumber) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select goal.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn", edit as "edit: EditNumber"
        from goal join person on person.id = owner_id
        where number = $1 for no key update of goal"#,
        number.get(),
    )
    .fetch_optional(&mut *db)
    .await?;
    with_words(db, row).await
}

/// Reads the words after the lock, in a query of their own. A join that waits for the lock
/// does not see the edit it waited for, and finds nothing.
async fn with_words(db: &mut PgConnection, row: Option<Row>) -> sqlx::Result<Option<Goal>> {
    let Some(row) = row else {
        return Ok(None);
    };
    let words = sqlx::query_as!(
        WordsRow,
        r#"select outcome, why, horizon as "horizon: HorizonColumn", interface,
            criteria as "criteria: Json<Vec<Criterion>>"
        from goal_edit where goal_id = $1 and edit = $2"#,
        GoalId::from(row.id).uuid(),
        row.edit.get(),
    )
    .fetch_one(db)
    .await?;
    Ok(Some(row.with(words.into())))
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
        r#"with created as (
            insert into goal (product, owner_id) values ($1, $2)
            returning id, number, product, owner_id, edit
        ), words as (
            insert into goal_edit (goal_id, edit, outcome, why, horizon, interface, criteria)
            select id, edit, $3, $4, $5, $6, $7 from created
        )
        select created.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn", edit as "edit: EditNumber"
        from created join person on person.id = owner_id"#,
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
    Ok(row.with(text.clone()))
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
        r#"with edited as (
            update goal set edit = edit + 1 where id = $1 and edit = $2 returning id, edit
        )
        insert into goal_edit (goal_id, edit, outcome, why, horizon, interface, criteria)
        select id, edit, $3, $4, $5, $6, $7 from edited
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
