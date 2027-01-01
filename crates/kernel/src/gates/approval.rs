use alloc::{collections::BTreeSet, vec::Vec};

use crate::{
    approvals::{Answered, Owners, Version},
    gates::Gap,
    ids::PersonId,
    issues::{Goal, Issue, MapApproval},
    proofs::proof,
    repos::Change,
    runs::{Purpose, Run, built, failed_landing, first_landing, of_attempt, reverted_because},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Approval {
    Goal,
    MapChange,
    Merge,
}

/// The owners whose yes is missing, and to what.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Unapproved {
    pub approval: Approval,
    pub version: Version,
    pub owners: BTreeSet<PersonId>,
}

impl Issue {
    /// Whether the goal, as it is written now, has every yes that it needs.
    #[must_use]
    pub fn has_approved_goal(&self) -> bool {
        goal(self).is_none()
    }
}

pub(super) fn goal(issue: &Issue) -> Option<Gap> {
    let goal = issue.goal.as_ref()?;
    missing(Approval::Goal, &goal.version, &goal.owners, &goal.answers)
}

pub(super) fn map_change(issue: &Issue, version: &Version) -> Option<Gap> {
    missing(
        Approval::MapChange,
        version,
        &issue.map.owners,
        &issue.map.answers,
    )
}

pub(super) fn merge(issue: &Issue, change: &Change) -> Option<Gap> {
    missing(
        Approval::Merge,
        &change.version(),
        &merge_owners(&issue.map, issue.owner),
        &issue.merge_answers,
    )
}

/// Whether an owner said no to this version.
pub(crate) fn is_refused(issue: &Issue, unapproved: &Unapproved) -> bool {
    let version = &unapproved.version;
    match unapproved.approval {
        Approval::Goal => issue
            .goal
            .as_ref()
            .is_some_and(|goal| goal.owners.refused(version, &goal.answers)),
        Approval::MapChange => issue.map.owners.refused(version, &issue.map.answers),
        Approval::Merge => {
            merge_owners(&issue.map, issue.owner).refused(version, &issue.merge_answers)
        }
    }
}

/// Until a part is on main, a no stops the change. After a revert or a failed landing there
/// is nothing left to approve.
pub(super) fn can_still_be_refused(runs: &[Run], attempt: u32) -> bool {
    let ours = || of_attempt(runs, attempt);
    first_landing(ours()).is_none()
        && reverted_because(ours()).is_none()
        && failed_landing(ours(), Purpose::Change).is_none()
}

/// Each version that this attempt needs a yes to, and everyone who owns it. An answer that
/// is there already changes nothing.
#[must_use]
pub fn wanted(
    goal: Option<&Goal>,
    map: &MapApproval,
    owner: PersonId,
    runs: &[Run],
    attempt: u32,
) -> Vec<Unapproved> {
    if !can_still_be_refused(runs, attempt) {
        return Vec::new();
    }
    let from = |approval, version: &Version, owners: &Owners| Unapproved {
        approval,
        version: version.clone(),
        owners: owners.unapproved(version, &[]),
    };
    let goal = goal.map(|goal| from(Approval::Goal, &goal.version, &goal.owners));
    let found = proof(runs, attempt).and_then(|proof| proof.map);
    let maps = map
        .planned
        .iter()
        .chain(found)
        .map(|version| from(Approval::MapChange, version, &map.owners));
    let merge = built(runs, attempt).map(|change| {
        from(
            Approval::Merge,
            &change.version(),
            &merge_owners(map, owner),
        )
    });
    goal.into_iter().chain(maps).chain(merge).collect()
}

/// Everyone whose parts the change touches, and the owner of the issue.
fn merge_owners(map: &MapApproval, owner: PersonId) -> Owners {
    map.owners.and(owner)
}

fn missing(
    approval: Approval,
    version: &Version,
    owners: &Owners,
    answers: &[Answered],
) -> Option<Gap> {
    let missing = owners.unapproved(version, answers);
    (!missing.is_empty()).then(|| {
        Gap::Unapproved(Unapproved {
            approval,
            version: version.clone(),
            owners: missing,
        })
    })
}
