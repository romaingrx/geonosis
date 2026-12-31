use crate::{
    approvals::{Answer, Version},
    gates::done,
    ids::RunId,
    issues::Issue,
    runs::{Intent, Job, Outcome, Output, Status},
};

/// Why an issue came back to its builder. What only the hidden checks know has no run here,
/// so nobody can read its words from it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Setback {
    Build(RunId),
    Review(RunId),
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
    /// None in a first attempt, and after a new plan, because an old reason says nothing
    /// about that. It names one reason, also when `decide` found two at once.
    #[must_use]
    pub fn setback(&self) -> Option<Setback> {
        if self.attempt_runs().any(|run| run.job == Job::Plan) {
            return None;
        }
        let before = Self {
            attempt: self.attempt.checked_sub(1)?,
            ..self.clone()
        };
        let runs = || before.attempt_runs().rev();
        // A person can let a failed run try again. Then it sent nothing back.
        let failed = || {
            runs().filter(|run| {
                run.status == Status::Ended(Outcome::Failed) && !before.retried.contains(&run.id)
            })
        };

        if failed().any(|run| run.job == Job::LiveCheck) {
            return Some(Setback::LiveCheck);
        }
        failed()
            .find_map(|run| match &run.job {
                Job::Build { .. } => Some(Setback::Build(run.id)),
                Job::Review { .. } => Some(Setback::Review(run.id)),
                // It only counts when the judge agrees.
                Job::Check { .. } => done(&before, &Job::Judge { check: run.id })
                    .is_ok()
                    .then_some(Setback::HiddenChecks),
                Job::Combine {
                    intent: Intent::Change,
                    ..
                } => Some(Setback::Conflict),
                Job::Combine {
                    intent: Intent::Revert { .. } | Intent::Publish,
                    ..
                }
                | Job::Plan
                | Job::WriteChecks { .. }
                | Job::TryChecks { .. }
                | Job::TryAccess
                | Job::Judge { .. }
                | Job::Land(_)
                | Job::LiveCheck => None,
            })
            .or_else(|| {
                let check = runs().find(|run| matches!(run.job, Job::Check { .. }))?;
                let is_same = check.output() == Some(&Output::Map(None));
                (is_same && before.map.planned.is_some()).then_some(Setback::SameMap)
            })
            .or_else(|| {
                // A combination with a newer main asks for no new yes.
                let version = before.built()?.version();
                let mut answers = before.merge_answers.iter();
                answers
                    .any(|answered| answered.version == version && answered.answer == Answer::No)
                    .then_some(Setback::Refused(version))
            })
    }
}
