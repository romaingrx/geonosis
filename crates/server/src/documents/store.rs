//! Nothing else reads or writes the tables `document` and `document_version`.

use kernel::{
    ids::{DocumentId, PersonId},
    products::ProductName,
};
use sqlx::{PgConnection, PgExecutor, types::Json};

use super::{Content, Head, Kind, Listed, Stored, Version, VersionNumber};
use crate::{
    columns::{LoginColumn, ProductColumn, json},
    context::Reader,
    keys::{Key as _, KeyColumn},
};

struct Row<T> {
    number: VersionNumber,
    content: Json<T>,
}

impl<T> From<Row<T>> for Version<T> {
    fn from(row: Row<T>) -> Self {
        Self {
            number: row.number,
            content: row.content.0,
        }
    }
}

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn insert<C: Content>(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    content: &C,
    person: PersonId,
) -> sqlx::Result<DocumentId> {
    let id = sqlx::query_scalar!(
        r#"with created as (
            insert into document (kind, product) values ($1, $2) returning id, version
        )
        insert into document_version (document_id, number, content, saved_by)
        select id, version, $3, $4 from created
        returning document_id as "id: KeyColumn""#,
        C::KIND as Kind,
        product.as_str(),
        json(content.saved())?,
        person.uuid(),
    )
    .fetch_one(db)
    .await?;
    Ok(id.into())
}

/// Keeps others from saving a version until the end of the transaction.
pub(crate) async fn lock(
    db: impl PgExecutor<'_>,
    document: DocumentId,
) -> sqlx::Result<Option<Head>> {
    sqlx::query_as!(
        Head,
        r#"select kind as "kind: Kind", product as "product: ProductColumn",
            version as "newest: VersionNumber"
        from document where id = $1 for no key update"#,
        document.uuid(),
    )
    .fetch_optional(db)
    .await
}

/// The newest version, which stays the newest until the end of the transaction.
pub(crate) async fn keep<C: Content>(
    db: &mut PgConnection,
    document: DocumentId,
) -> sqlx::Result<Version<C::Saved>> {
    sqlx::query!(
        "select from document where id = $1 for share",
        document.uuid()
    )
    .execute(&mut *db)
    .await?;
    // A query that waits for the lock does not see the version that it waited for.
    newest::<C>(db, document).await
}

/// For a page. Somebody can save another one right afterwards.
pub(crate) async fn newest<C: Content>(
    db: impl PgExecutor<'_>,
    document: DocumentId,
) -> sqlx::Result<Version<C::Saved>> {
    let row = sqlx::query_as!(
        Row,
        r#"select number as "number: VersionNumber", content as "content: Json<C::Saved>"
        from document join document_version on document_id = id and number = version
        where id = $1"#,
        document.uuid(),
    )
    .fetch_one(db)
    .await?;
    Ok(row.into())
}

/// The same for many documents, in their order. One that does not exist is an error.
pub(crate) async fn newest_of<C: Content>(
    db: impl PgExecutor<'_>,
    documents: &[DocumentId],
) -> sqlx::Result<Vec<Version<C::Saved>>> {
    let rows = sqlx::query_as!(
        Row,
        r#"select number as "number: VersionNumber", content as "content: Json<C::Saved>"
        from unnest($1::uuid[]) with ordinality as asked (asked_id, place)
        join document on id = asked_id
        join document_version on document_id = id and number = version
        order by place"#,
        &documents
            .iter()
            .map(|document| document.uuid())
            .collect::<Vec<_>>(),
    )
    .fetch_all(db)
    .await?;
    if rows.len() != documents.len() {
        return Err(sqlx::Error::RowNotFound);
    }
    Ok(rows.into_iter().map(Version::from).collect())
}

pub(crate) async fn at<C: Content>(
    db: impl PgExecutor<'_>,
    document: DocumentId,
    number: VersionNumber,
) -> sqlx::Result<C::Saved> {
    let content = sqlx::query_scalar!(
        r#"select content as "content: Json<C::Saved>" from document_version
        where document_id = $1 and number = $2"#,
        document.uuid(),
        number.get(),
    )
    .fetch_one(db)
    .await?;
    Ok(content.0)
}

/// The database refuses a `number` that is not the next one.
pub(super) async fn append(
    db: impl PgExecutor<'_>,
    document: DocumentId,
    number: VersionNumber,
    content: &impl Content,
    person: PersonId,
) -> sqlx::Result<bool> {
    let appended = sqlx::query!(
        "with saved as (
            update document set version = $2 where id = $1 returning id, version
        )
        insert into document_version (document_id, number, content, saved_by)
        select id, version, $3, $4 from saved",
        document.uuid(),
        number.get(),
        json(content.saved())?,
        person.uuid(),
    )
    .execute(db)
    .await?;
    Ok(appended.rows_affected() == 1)
}

/// Every version, from new to old.
pub(crate) async fn all<C: Content>(
    db: impl PgExecutor<'_>,
    document: DocumentId,
) -> sqlx::Result<Vec<Version<C::Saved>>> {
    let rows = sqlx::query_as!(
        Row,
        r#"select number as "number: VersionNumber", content as "content: Json<C::Saved>"
        from document_version where document_id = $1 order by number desc"#,
        document.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(rows.into_iter().map(Version::from).collect())
}

/// Whether this reader may know that the document exists.
pub(crate) async fn is_visible(
    db: impl PgExecutor<'_>,
    reader: Reader,
    document: DocumentId,
) -> sqlx::Result<bool> {
    let found = sqlx::query!(
        "select from document where id = $1 and role_in($2, product) is not null",
        document.uuid(),
        reader.person().uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(found.is_some())
}

pub(super) async fn versions_for(
    db: impl PgExecutor<'_>,
    reader: Reader,
    document: DocumentId,
) -> sqlx::Result<Vec<Listed>> {
    sqlx::query_as!(
        Listed,
        r#"select number as "number: VersionNumber", login as "by: LoginColumn", saved_at as at
        from document
        join document_version on document_id = document.id
        join person on person.id = saved_by
        where document.id = $1 and role_in($2, product) is not null
        order by number desc"#,
        document.uuid(),
        reader.person().uuid(),
    )
    .fetch_all(db)
    .await
}

pub(super) async fn version_for(
    db: impl PgExecutor<'_>,
    reader: Reader,
    document: DocumentId,
    number: VersionNumber,
) -> sqlx::Result<Option<Stored>> {
    let row = sqlx::query!(
        r#"select number as "number: VersionNumber", login as "by: LoginColumn", saved_at as at,
            document.kind as "kind: Kind", content
        from document
        join document_version on document_id = document.id
        join person on person.id = saved_by
        where document.id = $1 and number = $2 and role_in($3, product) is not null"#,
        document.uuid(),
        number.get(),
        reader.person().uuid(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| Stored {
        info: Listed {
            number: row.number,
            by: row.by.into(),
            at: row.at,
        },
        kind: row.kind,
        content: row.content,
    }))
}
