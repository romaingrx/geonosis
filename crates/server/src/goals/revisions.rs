//! Which criteria may change under a yes, and with which revision.

use api::goals::Criterion;
use thiserror::Error;

use crate::documents::VersionNumber;

#[derive(Clone, Debug, Error, PartialEq, Eq)]
pub enum InvalidRevision {
    #[error(
        "`{0}` is new or means something else, so its revision is 1 in a new goal, and else one more than the edit that you read"
    )]
    Wrong(String),
    #[error("only a person on the web page can say that the new words of `{0}` mean the same")]
    Reworded(String),
}

/// A yes and a proof stay valid while the revision stays the same. So an agent cannot change
/// the words under it. A new meaning takes the number of the version that makes it, so no
/// revision comes back, even when a criterion was gone in between.
pub(super) fn check(
    number: VersionNumber,
    before: &[Criterion],
    after: &[Criterion],
    may_reword: bool,
) -> Result<(), InvalidRevision> {
    for new in after {
        let same_meaning = |old: &&Criterion| old.id == new.id && old.revision == new.revision;
        match before.iter().find(same_meaning) {
            Some(old) if old == new || may_reword => {}
            Some(_) => return Err(InvalidRevision::Reworded(new.id.clone())),
            None if i64::from(new.revision) == i64::from(number.get()) => {}
            None => return Err(InvalidRevision::Wrong(new.id.clone())),
        }
    }
    Ok(())
}
