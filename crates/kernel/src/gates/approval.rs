use alloc::collections::BTreeSet;

use crate::{
    approvals::{Answered, Owners, Version},
    gates::Gap,
    ids::PersonId,
    issues::Issue,
    repos::Change,
    runs::{Job, Purpose, Run, of_attempt, reverted_because},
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
        &merge_owners(issue),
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
        Approval::Merge => merge_owners(issue).refused(version, &issue.merge_answers),
    }
}

/// Until a part is on main, a no stops the change. After a revert there is nothing left
/// to approve.
#[must_use]
pub fn can_still_be_refused(runs: &[Run], attempt: u32) -> bool {
    let has_landed = |run: &Run| {
        run.output().is_some()
            && matches!(&run.job, Job::Land(landing) if landing.purpose == Purpose::Change)
    };
    !of_attempt(runs, attempt).any(has_landed)
        && reverted_because(of_attempt(runs, attempt)).is_none()
}

/// Everyone whose parts the change touches, and the owner of the issue.
fn merge_owners(issue: &Issue) -> Owners {
    issue.map.owners.and(issue.owner)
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
