use kernel::{
    authorization::Role,
    ids::{IssueId, PersonId, RunId},
    products::ProductName,
};
use sqlx::{PgConnection, PgExecutor};

use crate::keys::{Key as _, KeyColumn};

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "role", rename_all = "snake_case")]
enum RoleColumn {
    Member,
    Admin,
}

pub(super) struct RunOf {
    pub(super) person: PersonId,
    pub(super) issue: Option<IssueId>,
}

impl From<RoleColumn> for Role {
    fn from(role: RoleColumn) -> Self {
        match role {
            RoleColumn::Member => Self::Member,
            RoleColumn::Admin => Self::Admin,
        }
    }
}

pub(super) async fn run(
    db: impl PgExecutor<'_>,
    run: RunId,
    product: &ProductName,
) -> sqlx::Result<Option<RunOf>> {
    let row = sqlx::query!(
        r#"select issue_id as "issue: KeyColumn", person_id as "person: KeyColumn"
        from run where id = $1 and product = $2"#,
        run.uuid(),
        product.as_str(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| RunOf {
        person: row.person.into(),
        issue: row.issue.map(Into::into),
    }))
}

/// Whoever takes this role away waits until the transaction has ended. Lock every row that
/// `role_in` reads.
pub(super) async fn hold_role(
    db: &mut PgConnection,
    person: PersonId,
    product: &ProductName,
) -> sqlx::Result<Option<Role>> {
    sqlx::query!("select from person where id = $1 for share", person.uuid())
        .execute(&mut *db)
        .await?;
    sqlx::query!(
        "select from member where person_id = $1 and product = $2 for share",
        person.uuid(),
        product.as_str(),
    )
    .execute(&mut *db)
    .await?;
    role(db, person, product).await
}

pub(super) async fn role(
    db: impl PgExecutor<'_>,
    person: PersonId,
    product: &ProductName,
) -> sqlx::Result<Option<Role>> {
    let role = sqlx::query_scalar!(
        r#"select role_in($1, $2) as "role: RoleColumn""#,
        person.uuid(),
        product.as_str(),
    )
    .fetch_one(db)
    .await?;
    Ok(role.map(Role::from))
}
