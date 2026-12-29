use alloc::{
    collections::{BTreeMap, BTreeSet},
    string::String,
    vec::Vec,
};

use crate::{
    approvals::Version,
    criteria::{Covered, unproven},
    runs::{Cause, Outcome, Output},
};

/// What the hidden checks did before anything was built.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Trial {
    pub checks: Vec<TriedCheck>,
    pub mistakes: Vec<PlantedMistake>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct TriedCheck {
    pub name: String,
    pub proves: BTreeSet<Covered>,
    pub kind: CheckKind,
    /// On main, where the feature is missing.
    pub on_main: Verdict,
    /// On a feature that is there but does nothing useful.
    pub on_stub: Verdict,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum CheckKind {
    /// Shows that something new works.
    New,
    /// Shows that something old still works.
    Guard,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Verdict {
    Passed,
    Failed,
    /// It could not run, which says nothing about the product.
    Broken,
}

/// A mistake that was put into the product on purpose.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct PlantedMistake {
    pub name: String,
    pub fate: Fate,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Fate {
    /// The name of a check that failed because of it.
    CaughtBy(String),
    /// Why no check has to catch it.
    Accepted(String),
    Missed,
}

/// Why the hidden checks cannot be trusted yet.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Weakness {
    Unproven(Covered),
    /// A new check that does not fail without the feature.
    PassesWithoutFeature(String),
    /// A new check that a useless feature gets past.
    PassesWithStub(String),
    GuardFails(String),
    Broken(String),
    MissedMistake(String),
}

/// The hidden checks are good when this is empty.
#[must_use]
pub fn weaknesses(covers: &BTreeSet<Covered>, trial: &Trial) -> Vec<Weakness> {
    let proven = trial
        .checks
        .iter()
        .flat_map(|check| check.proves.iter().cloned())
        .collect();
    let missing = unproven(covers, &proven)
        .into_iter()
        .map(Weakness::Unproven);
    let weak = trial.checks.iter().filter_map(TriedCheck::weakness);
    let missed = trial
        .mistakes
        .iter()
        .filter(|mistake| !trial.explains(&mistake.fate))
        .map(|mistake| Weakness::MissedMistake(mistake.name.clone()));
    missing.chain(weak).chain(missed).collect()
}

/// How a run of the hidden checks ends. Each check that was written needs a verdict, so
/// that a missing one never looks like a pass.
#[must_use]
pub fn check_outcome(
    written: &BTreeSet<String>,
    results: &BTreeMap<String, Verdict>,
    map: Option<Version>,
) -> Outcome {
    let is_whole = !written.is_empty() && results.keys().eq(written);
    if results.values().any(|verdict| *verdict == Verdict::Failed) {
        Outcome::Failed
    } else if !is_whole || results.values().any(|verdict| *verdict == Verdict::Broken) {
        Outcome::Broken(Cause::Unusable)
    } else {
        Outcome::Passed(Output::Map(map))
    }
}

impl Trial {
    /// How the run that tried the checks ends.
    #[must_use]
    pub fn outcome(&self, covers: &BTreeSet<Covered>) -> Outcome {
        if weaknesses(covers, self).is_empty() {
            Outcome::Passed(Output::Nothing)
        } else {
            Outcome::Failed
        }
    }

    fn explains(&self, fate: &Fate) -> bool {
        match fate {
            Fate::CaughtBy(name) => self.checks.iter().any(|check| check.name == *name),
            Fate::Accepted(reason) => !reason.trim().is_empty(),
            Fate::Missed => false,
        }
    }
}

impl TriedCheck {
    fn weakness(&self) -> Option<Weakness> {
        let name = || self.name.clone();
        match (self.kind, self.on_main, self.on_stub) {
            (_, Verdict::Broken, _) | (_, _, Verdict::Broken) => Some(Weakness::Broken(name())),
            (CheckKind::New, Verdict::Passed, _) => Some(Weakness::PassesWithoutFeature(name())),
            (CheckKind::New, Verdict::Failed, Verdict::Passed) => {
                Some(Weakness::PassesWithStub(name()))
            }
            (CheckKind::Guard, Verdict::Failed, _) => Some(Weakness::GuardFails(name())),
            (CheckKind::New, Verdict::Failed, Verdict::Failed)
            | (CheckKind::Guard, Verdict::Passed, Verdict::Passed | Verdict::Failed) => None,
        }
    }
}
