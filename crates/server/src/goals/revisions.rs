//! Which revision each criterion may have.

use api::goals::Criterion;
use thiserror::Error;

use crate::documents::VersionNumber;

#[derive(Clone, Debug, Error, PartialEq, Eq)]
#[error(
    "`{0}` is new or has other words, so its revision is 1 in a new goal, and else one more than the edit that you read"
)]
pub struct InvalidRevision(String);

/// A yes and a proof stay valid while the revision stays the same, so nobody can change the
/// words under it. Other words take the number of the version that makes them, so no revision
/// comes back, even when a criterion was gone in between.
pub(super) fn check(
    number: VersionNumber,
    before: &[Criterion],
    after: &[Criterion],
) -> Result<(), InvalidRevision> {
    let is_wrong = |new: &&Criterion| {
        !before.contains(new) && i64::from(new.revision) != i64::from(number.get())
    };
    after
        .iter()
        .find(is_wrong)
        .map_or(Ok(()), |new| Err(InvalidRevision(new.id.clone())))
}
