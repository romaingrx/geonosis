use kernel::products::ProductName;
use sqlx::{PgExecutor, types::Json};

use super::{HiddenChecks, Setup};
use crate::{
    columns::json,
    documents::{Version, VersionNumber},
};

struct Row {
    number: VersionNumber,
    content: Json<Setup>,
}

/// Two servers that start together save the same version only once.
pub(super) async fn lock(db: impl PgExecutor<'_>) -> sqlx::Result<()> {
    sqlx::query!("lock table setup_version in share row exclusive mode")
        .execute(db)
        .await?;
    Ok(())
}

/// None before core worked on this product.
pub(crate) async fn newest(
    db: impl PgExecutor<'_>,
    product: &ProductName,
) -> sqlx::Result<Option<Version<Setup>>> {
    let row = sqlx::query_as!(
        Row,
        r#"select number as "number: VersionNumber", content as "content: Json<Setup>"
        from setup_version where product = $1 order by number desc limit 1"#,
        product.as_str(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Version {
        number: row.number,
        content: row.content.0,
    }))
}

pub(crate) async fn at(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    number: VersionNumber,
) -> sqlx::Result<Setup> {
    let content = sqlx::query_scalar!(
        r#"select content as "content: Json<Setup>" from setup_version
        where product = $1 and number = $2"#,
        product.as_str(),
        number.get(),
    )
    .fetch_one(db)
    .await?;
    Ok(content.0)
}

/// The database refuses a `number` that is not the next one.
pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    number: VersionNumber,
    setup: &Setup,
) -> sqlx::Result<()> {
    sqlx::query!(
        "insert into setup_version (product, number, content) values ($1, $2, $3)",
        product.as_str(),
        number.get(),
        json(setup)?,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// The hidden checks that open issues of any product started with, from the newest version.
pub(crate) async fn left_checks(
    db: impl PgExecutor<'_>,
) -> sqlx::Result<Vec<(String, HiddenChecks)>> {
    let used = sqlx::query!(
        r#"select product, content as "content: Json<Setup>" from setup_version
        where exists(select from issue
            where issue.product = setup_version.product
                and issue.setup_version = setup_version.number and state <> 'closed')
        order by number desc"#,
    )
    .fetch_all(db)
    .await?;
    let used = used.into_iter().filter_map(|row| {
        let hidden = row.content.0.settings.proof.hidden_checks()?;
        Some((row.product, hidden))
    });
    Ok(used.collect())
}

/// Whether [`give_to_older_issues`] would give a version to an issue.
pub(crate) async fn has_older_issues(
    db: impl PgExecutor<'_>,
    product: &ProductName,
) -> sqlx::Result<bool> {
    sqlx::query_scalar!(
        r#"select exists(select from issue
            where product = $1 and setup_version is null
                and exists(select from run
                    where issue_id = issue.id and place = 'pod' and harness is not null)
        ) as "has_some!""#,
        product.as_str(),
    )
    .fetch_one(db)
    .await
}

/// Agents worked on these issues before there were versions.
pub(super) async fn give_to_older_issues(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    number: VersionNumber,
) -> sqlx::Result<()> {
    sqlx::query!(
        "update issue set setup_version = $2
        where product = $1 and setup_version is null
            and exists(select from run
                where issue_id = issue.id and place = 'pod' and harness is not null)",
        product.as_str(),
        number.get(),
    )
    .execute(db)
    .await?;
    Ok(())
}
