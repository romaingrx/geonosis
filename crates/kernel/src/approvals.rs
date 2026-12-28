use alloc::{collections::BTreeSet, string::String};

use crate::ids::PersonId;

/// Names exactly what a person approved: the meaning of a goal, a planned map
/// change or a commit. Two versions are the same only when their text is.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Version(String);

impl Version {
    #[must_use]
    pub const fn new(text: String) -> Self {
        Self(text)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// Everyone who must say yes. There is always one, because an empty list would
/// approve anything.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Owners(BTreeSet<PersonId>);

impl Owners {
    #[must_use]
    pub fn new(first: PersonId, others: impl IntoIterator<Item = PersonId>) -> Self {
        let mut owners: BTreeSet<_> = others.into_iter().collect();
        owners.insert(first);
        Self(owners)
    }

    /// The same people and this one.
    #[must_use]
    pub fn and(&self, person: PersonId) -> Self {
        Self::new(person, self.0.iter().copied())
    }

    /// Whether one of them said no to this version. The no of somebody who does not own
    /// it any more does not count.
    #[must_use]
    pub fn refused(&self, version: &Version, answers: &[Answered]) -> bool {
        self.0
            .iter()
            .any(|owner| newest(*owner, version, answers) == Some(Answer::No))
    }

    /// The owners whose yes to this version is missing. The newest answer about a
    /// version counts, so `answers` goes from old to new.
    #[must_use]
    pub fn unapproved(&self, version: &Version, answers: &[Answered]) -> BTreeSet<PersonId> {
        let said_yes = |owner: &PersonId| newest(*owner, version, answers) == Some(Answer::Yes);
        self.0
            .iter()
            .copied()
            .filter(|owner| !said_yes(owner))
            .collect()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Answer {
    Yes,
    No,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Answered {
    /// The owner who was asked. Another person can answer when the owner is away.
    pub owner: PersonId,
    pub version: Version,
    pub answer: Answer,
}

fn newest(owner: PersonId, version: &Version, answers: &[Answered]) -> Option<Answer> {
    answers
        .iter()
        .rev()
        .find(|answered| answered.owner == owner && answered.version == *version)
        .map(|answered| answered.answer)
}
