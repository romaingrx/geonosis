//! Which criteria may change under a yes, and with which revision.

use api::goals::Criterion;
use thiserror::Error;

/// Counts the edits of a goal, also the small ones.
#[derive(Clone, Copy, Debug, PartialEq, Eq, sqlx::Type)]
#[sqlx(transparent)]
pub struct EditNumber(i32);

#[derive(Clone, Debug, Error, PartialEq, Eq)]
pub enum InvalidRevision {
    #[error(
        "`{0}` is new or means something else, so its revision is 1 in a new goal, and else one more than the edit that you read"
    )]
    Wrong(String),
    #[error("only a person on the web page can say that the new words of `{0}` mean the same")]
    Reworded(String),
}

impl EditNumber {
    /// A new goal.
    pub const FIRST: Self = Self(1);

    #[must_use]
    pub const fn new(number: i32) -> Self {
        Self(number)
    }

    #[must_use]
    pub const fn get(self) -> i32 {
        self.0
    }

    pub(super) const fn next(self) -> Self {
        Self(self.0.saturating_add(1))
    }

    /// A yes and a proof stay valid while the revision stays the same. So an agent cannot
    /// change the words under it. A new meaning takes the number of the edit that makes it,
    /// so no revision comes back, even when a criterion was gone in between.
    pub(super) fn check(
        self,
        before: &[Criterion],
        after: &[Criterion],
        may_reword: bool,
    ) -> Result<(), InvalidRevision> {
        for new in after {
            let same_meaning = |old: &&Criterion| old.id == new.id && old.revision == new.revision;
            match before.iter().find(same_meaning) {
                Some(old) if old == new || may_reword => {}
                Some(_) => return Err(InvalidRevision::Reworded(new.id.clone())),
                None if i64::from(new.revision) == i64::from(self.0) => {}
                None => return Err(InvalidRevision::Wrong(new.id.clone())),
            }
        }
        Ok(())
    }
}
