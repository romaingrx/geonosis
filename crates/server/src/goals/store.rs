use api::goals::GoalText;
use kernel::{
    ids::{DocumentId, GoalId, PersonId},
    products::ProductName,
};
use sqlx::{PgConnection, PgExecutor};

use super::{Goal, Summary, Words, document};
use crate::{
    columns::{LoginColumn, ProductColumn},
    context::Reader,
    documents::{self, Version, VersionNumber},
    keys::{Key as _, KeyColumn},
    numbers::GoalNumber,
    pages::Slice,
    people::Login,
};

/// A goal without its words.
struct Row {
    id: KeyColumn,
    number: GoalNumber,
    product: ProductName,
    owner_id: KeyColumn,
    login: Login,
}

impl Row {
    fn with(self, words: Version<GoalText>) -> Goal {
        Goal {
            id: self.id.into(),
            number: self.number,
            product: self.product,
            owner: self.owner_id.into(),
            owner_login: self.login,
            edit: words.number,
            text: words.content,
        }
    }
}

/// For a page. The goal can change right afterwards.
pub(crate) async fn read(db: &mut PgConnection, goal: GoalId) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select goal.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn"
        from goal join person on person.id = owner_id
        where goal.id = $1"#,
        goal.uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    newest(db, row).await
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
            login as "login: LoginColumn"
        from goal join person on person.id = owner_id
        where number = $1 and role_in($2, product) is not null"#,
        number.get(),
        reader.person().uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    newest(db, row).await
}

/// From new to old. Give it a snapshot, so that the counts and the words fit together.
pub(super) async fn list(
    db: &mut PgConnection,
    reader: Reader,
    slice: &Slice<GoalNumber>,
) -> sqlx::Result<Vec<Summary>> {
    let rows = sqlx::query!(
        r#"select goal.id as "id: KeyColumn", goal.number as "number: GoalNumber",
            goal.product as "product: ProductColumn", login as "owner: LoginColumn",
            count(issue.id)::integer as "issues!",
            (count(issue.id) filter (where state = 'closed'))::integer as "closed!"
        from goal
        join person on person.id = goal.owner_id
        left join issue on goal_id = goal.id
        where ($1::integer is null or goal.number < $1)
            and role_in($3, goal.product) is not null
        group by goal.id, login
        order by goal.number desc
        limit $2"#,
        slice.after.map(GoalNumber::get),
        slice.rows(),
        reader.person().uuid(),
    )
    .fetch_all(&mut *db)
    .await?;
    let documents: Vec<_> = rows.iter().map(|row| document(row.id.into())).collect();
    let words = documents::newest_of::<Words>(db, &documents).await?;
    Ok(rows
        .into_iter()
        .zip(words)
        .map(|(row, words)| Summary {
            number: row.number,
            product: row.product.into(),
            owner: row.owner.into(),
            text: words.content,
            issues: row.issues,
            closed: row.closed,
        })
        .collect())
}

/// Keeps the goal as it is until the end of the transaction.
pub(crate) async fn find(db: &mut PgConnection, goal: GoalId) -> sqlx::Result<Option<Goal>> {
    let row = sqlx::query_as!(
        Row,
        r#"select goal.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn"
        from goal join person on person.id = owner_id
        where goal.id = $1 for share of goal"#,
        goal.uuid(),
    )
    .fetch_optional(&mut *db)
    .await?;
    kept(db, row).await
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
            login as "login: LoginColumn"
        from goal join person on person.id = owner_id
        where product = $1 and number = $2 for share of goal"#,
        product.as_str(),
        number.get(),
    )
    .fetch_optional(&mut *db)
    .await?;
    kept(db, row).await
}

async fn newest(db: &mut PgConnection, row: Option<Row>) -> sqlx::Result<Option<Goal>> {
    let Some(row) = row else {
        return Ok(None);
    };
    let words = documents::newest::<Words>(db, document(row.id.into())).await?;
    Ok(Some(row.with(words)))
}

async fn kept(db: &mut PgConnection, row: Option<Row>) -> sqlx::Result<Option<Goal>> {
    let Some(row) = row else {
        return Ok(None);
    };
    let words = documents::keep::<Words>(db, document(row.id.into())).await?;
    Ok(Some(row.with(words)))
}

pub(super) async fn insert(
    db: &mut PgConnection,
    document: DocumentId,
    product: &ProductName,
    owner: PersonId,
) -> sqlx::Result<Goal> {
    let row = sqlx::query_as!(
        Row,
        r#"with created as (
            insert into goal (id, product, owner_id) values ($1, $2, $3)
            returning id, number, product, owner_id
        )
        select created.id as "id: KeyColumn", number as "number: GoalNumber",
            product as "product: ProductColumn", owner_id as "owner_id: KeyColumn",
            login as "login: LoginColumn"
        from created join person on person.id = owner_id"#,
        document.uuid(),
        product.as_str(),
        owner.uuid(),
    )
    .fetch_one(&mut *db)
    .await?;
    let words = documents::newest::<Words>(db, document).await?;
    Ok(row.with(words))
}

/// The interface that this version of the goal named.
pub(crate) async fn interface_at(
    db: impl PgExecutor<'_>,
    goal: GoalId,
    version: VersionNumber,
) -> sqlx::Result<String> {
    let text = documents::at::<Words>(db, document(goal), version).await?;
    Ok(text.interface)
}
