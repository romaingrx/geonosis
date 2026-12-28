use alloc::{collections::BTreeSet, string::String};

/// One thing that an issue must make true, in the meaning that it has now.
///
/// A proof keeps the same value, so a proof of an older meaning is not equal to it.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Covered {
    /// A criterion of the goal. Its revision rises only when its meaning changes,
    /// not when it is reworded.
    Criterion { id: String, revision: u32 },
    /// A promise of the map, for work that restores one. The map has no revisions,
    /// so the text itself says which meaning was proven.
    Promise { id: String, text: String },
}

/// What still needs a proof.
#[must_use]
pub fn unproven(needed: &BTreeSet<Covered>, proven: &BTreeSet<Covered>) -> BTreeSet<Covered> {
    needed.difference(proven).cloned().collect()
}
