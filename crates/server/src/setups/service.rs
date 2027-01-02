use kernel::products::ProductName;
use sqlx::PgPool;

use super::{Setup, SetupFact, store};
use crate::{
    documents::{Version, VersionNumber},
    history::{Change, Entry, FromTo},
};

/// Makes it the newest version, unless it is that already.
///
/// # Errors
///
/// Returns an error when the database fails.
pub async fn save(
    pool: &PgPool,
    product: &ProductName,
    setup: &Setup,
) -> sqlx::Result<VersionNumber> {
    let mut change = Change::by_core(pool).await?;
    let db = change.connection();
    store::lock(&mut *db).await?;
    let before = store::newest(&mut *db, product).await?;
    let number = match &before {
        Some(Version { number, content }) if content == setup => return Ok(*number),
        Some(Version { number, .. }) => number.next(),
        None => VersionNumber::FIRST,
    };
    store::insert(&mut *db, product, number, setup).await?;
    if before.is_none() {
        store::give_to_older_issues(db, product, number).await?;
    }
    let saved = SetupFact::Saved {
        version: FromTo {
            from: before.map(|before| before.number.get()),
            to: number.get(),
        },
    };
    change
        .record(Entry::new(product, product, &saved)?)
        .save()
        .await?;
    Ok(number)
}
