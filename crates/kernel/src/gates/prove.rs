use alloc::vec::Vec;

use crate::{
    gates::{Gap, Main, approval, build::built, done, evidence::Evidence},
    ids::RunId,
    issues::Issue,
    repos::Change,
    runs::{Job, Output},
};

pub(super) fn gaps(issue: &Issue, main: &Main) -> Vec<Gap> {
    match built(issue, main) {
        Err(gap) => [gap].into(),
        Ok(change) => [
            checked(issue, &change).err(),
            done(issue, &Job::Review { change }).err(),
        ]
        .into_iter()
        .flatten()
        .collect(),
    }
}

/// The run that proves these commits, with a map that was approved.
///
/// The map of the whole change is approved before its first part lands. After that,
/// main holds a part of the difference, so it is not compared again.
pub(super) fn checked(issue: &Issue, change: &Change) -> Evidence<RunId> {
    let checks = issue.hidden_checks().ok_or(Gap::Outdated)?;
    let run = done(
        issue,
        &Job::Check {
            change: change.clone(),
            checks: checks.clone(),
        },
    )?;
    let Some(Output::Map(found)) = run.output() else {
        return Err(Gap::Failed(run.id));
    };
    match found {
        _ if issue.has_landed() => Ok(run.id),
        Some(version) => approval::map_change(issue, version).map_or(Ok(run.id), Err),
        None if issue.map.planned.is_some() => Err(Gap::MapUnchanged(run.id)),
        None => Ok(run.id),
    }
}
