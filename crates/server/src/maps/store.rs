use api::maps::MapShape;
use kernel::{commits::CommitHash, products::ProductName};
use sqlx::{PgExecutor, types::Json};

use super::SavedMap;
use crate::{
    columns::{CommitColumn, ProductColumn},
    context::Reader,
    keys::Key as _,
    pages::Slice,
};

pub(super) async fn find(
    db: impl PgExecutor<'_>,
    reader: Reader,
    product: &ProductName,
) -> sqlx::Result<Option<SavedMap>> {
    sqlx::query_as!(
        SavedMap,
        r#"select product as "product: ProductColumn", commit as "commit: CommitColumn",
            shape as "shape: Json<MapShape>", saved_at
        from map where product = $1 and role_in($2, product) is not null"#,
        product.as_str(),
        reader.person().uuid(),
    )
    .fetch_optional(db)
    .await
}

/// In the order of the names.
pub(super) async fn list(
    db: impl PgExecutor<'_>,
    reader: Reader,
    slice: &Slice<ProductName>,
) -> sqlx::Result<Vec<SavedMap>> {
    sqlx::query_as!(
        SavedMap,
        r#"select product as "product: ProductColumn", commit as "commit: CommitColumn",
            shape as "shape: Json<MapShape>", saved_at
        from map
        where ($1::text is null or product collate "C" > $1)
            and role_in($3, product) is not null
        order by product collate "C"
        limit $2"#,
        slice.after.as_ref().map(ProductName::as_str),
        slice.rows(),
        reader.person().uuid(),
    )
    .fetch_all(db)
    .await
}

/// Returns the commit of the map before it.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn save(
    db: impl PgExecutor<'_>,
    product: &ProductName,
    commit: &CommitHash,
    shape: &MapShape,
) -> sqlx::Result<Option<CommitHash>> {
    let before = sqlx::query_scalar!(
        r#"insert into map (product, commit, shape) values ($1, $2, $3)
        on conflict (product) do update
            set commit = excluded.commit, shape = excluded.shape, saved_at = excluded.saved_at
        returning old.commit as "before?: CommitColumn""#,
        product.as_str(),
        commit.as_str(),
        Json(shape) as Json<&MapShape>,
    )
    .fetch_one(db)
    .await?;
    Ok(before.map(CommitHash::from))
}
