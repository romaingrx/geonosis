use api::feed::Author;
use time::OffsetDateTime;
use uuid::Uuid;

use super::{Subject, facts::SavedFact};

/// Something that Geonosis wrote into its history.
#[derive(Debug)]
pub(crate) struct Past {
    /// Its place in the history.
    pub(crate) seq: i64,
    pub(crate) id: Uuid,
    pub(crate) at: OffsetDateTime,
    pub(crate) by: Author,
    /// The [`Subject::name`] of what it is about.
    pub(crate) subject: String,
    pub(super) version: i32,
    pub(super) fact: SavedFact,
}

impl Past {
    /// # Errors
    ///
    /// Returns an error when it is not about this kind of object.
    pub(crate) fn fact<S: Subject>(&self) -> sqlx::Result<S::Fact> {
        self.fact.read::<S>(self.version)
    }
}
