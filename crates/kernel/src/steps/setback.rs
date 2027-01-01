use alloc::vec::Vec;

use crate::{
    approvals::{Answer, Version},
    ids::RunId,
    issues::{Fault, Issue},
    runs::{Intent, Job, Landing, Outcome, Output, Purpose, Run, Status},
};

/// Why an issue goes back to its builder. What only the hidden checks know has no run here,
/// so nobody can read its words from it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Setback {
    Build(RunId),
    Review(RunId),
    /// Required checks of the repo failed, so the code host did not land it.
    RequiredChecks(RunId),
    HiddenChecks,
    /// It was on main, and came out again.
    LiveCheck,
    /// It did not fit together with main.
    Conflict,
    /// The plan changes the map, and the build did not.
    SameMap,
    /// A person said no to the merge of this version.
    Refused(Version),
}

impl Issue {
    /// Everything in this attempt that speaks against its build, from old to new.
    #[must_use]
    pub fn setbacks(&self) -> Vec<Setback> {
        // A person can let a failed run try again. Then it sends nothing back.
        let has_failed = |run: &Run| {
            run.status == Status::Ended(Outcome::Failed) && !self.retried.contains(&run.id)
        };
        let is_check = |run: &&Run| matches!(run.job, Job::Check { .. });
        let newest_check = self.attempt_runs().rfind(is_check).map(|run| run.id);
        // Main has a part of the map change as soon as a part of the change landed.
        let mut repos = self.repos.iter();
        let has_the_map =
            self.map.planned.is_none() || repos.any(|repo| self.is_landed(Purpose::Change, repo));
        let is_same_map = |run: &Run| {
            !has_the_map && Some(run.id) == newest_check && run.output() == Some(&Output::Map(None))
        };
        self.attempt_runs()
            .filter_map(|run| {
                if has_failed(run) {
                    self.setback_of(run)
                } else {
                    is_same_map(run).then_some(Setback::SameMap)
                }
            })
            .chain(self.refused().map(Setback::Refused))
            .collect()
    }

    fn setback_of(&self, failed: &Run) -> Option<Setback> {
        match &failed.job {
            Job::Build { .. } => Some(Setback::Build(failed.id)),
            Job::Review { .. } => Some(Setback::Review(failed.id)),
            Job::Check { .. } => (self.faults.get(&failed.id) == Some(&Fault::Change))
                .then_some(Setback::HiddenChecks),
            Job::Combine {
                intent: Intent::Change,
                ..
            } => Some(Setback::Conflict),
            Job::Land(Landing {
                purpose: Purpose::Change,
                ..
            }) => Some(Setback::RequiredChecks(failed.id)),
            Job::LiveCheck => Some(Setback::LiveCheck),
            Job::Combine {
                intent: Intent::Revert { .. },
                ..
            }
            | Job::Land(Landing {
                purpose: Purpose::Revert,
                ..
            })
            | Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. } => None,
        }
    }

    /// The version that a person refused to merge. A combination with a newer main asks for
    /// no new yes.
    fn refused(&self) -> Option<Version> {
        let version = self.built()?.version();
        let mut answers = self.merge_answers.iter();
        answers
            .any(|answered| answered.version == version && answered.answer == Answer::No)
            .then_some(version)
    }
}
