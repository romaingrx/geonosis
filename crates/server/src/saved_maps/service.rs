use kernel::{authorization::Denied, commits::CommitHash, products::ProductName};
use sqlx::PgPool;
use thiserror::Error;

use super::{ListedMap, MapFact, MapOf, SavedMap, store};
use crate::{
    context::Context,
    history::{Change, Entry},
    maps::Map,
    pages::Slice,
};

/// What a caller can do with the saved maps.
#[derive(Clone, Debug)]
pub struct SavedMaps(Context);

#[derive(Debug, Error)]
#[error("cannot save the map: {0}")]
pub struct SaveError(#[from] sqlx::Error);

#[derive(Debug, Error)]
pub(crate) enum ReadError {
    #[error("this product has no saved map")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for SavedMaps {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl SavedMaps {
    pub(super) async fn get(&self, product: &ProductName) -> Result<SavedMap, ReadError> {
        store::find(self.0.pool(), self.0.reader()?, product)
            .await?
            .ok_or(ReadError::NotFound)
    }

    pub(super) async fn list(
        &self,
        slice: &Slice<ProductName>,
    ) -> Result<Vec<ListedMap>, ReadError> {
        Ok(store::list(self.0.pool(), self.0.reader()?, slice).await?)
    }
}

/// Saves the map that the code of this commit has. It asks for no role, because only whoever
/// runs the server can start it.
///
/// # Errors
///
/// Returns an error when the database fails.
pub async fn save(
    pool: &PgPool,
    product: &ProductName,
    commit: &CommitHash,
    map: &Map,
) -> Result<(), SaveError> {
    let mut change = Change::by_core(pool).await?;
    let before = store::save(change.connection(), product, commit, &map.into()).await?;
    let saved = Entry::new(product, MapOf(product), &MapFact::saved(before, commit))?;
    change.record(saved).save().await?;
    Ok(())
}
