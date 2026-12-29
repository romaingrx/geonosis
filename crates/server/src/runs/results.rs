//! What a result says about the work. The run that sends it never decides that itself.

use std::{
    collections::{BTreeMap, BTreeSet},
    iter,
};

use api::{
    issues::IssuePlan,
    maps,
    runs::{self as wire, HandIn, RunResult, WrittenCheck},
};
use kernel::{
    approvals::Version,
    commits::{CommitHash, InvalidCommitHash},
    criteria::Covered,
    proofs::{CheckKind, Fate, PlantedMistake, Trial, TriedCheck, Verdict, check_outcome},
    runs::{Cause, Job, NotAccepted, Outcome, Output},
};
use thiserror::Error;

use super::HandInError;
use crate::{
    decisions::RunQuestion,
    wire::{InvalidCommits, commits, covered},
};

/// What a run hands in, with details that can be true.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HandedIn(HandIn);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidHandIn {
    #[error("a result needs a summary")]
    NoSummary,
    #[error("a question and its options cannot be empty")]
    EmptyQuestion,
    #[error("the name of a model cannot be empty")]
    NoModel,
    #[error("a cost cannot be negative")]
    NegativeCost,
}

#[derive(Debug, Error)]
pub enum InvalidResult {
    #[error(transparent)]
    Commits(#[from] InvalidCommits),
    #[error(transparent)]
    Commit(#[from] InvalidCommitHash),
    #[error("the check `{0}` is there twice")]
    Repeated(String),
    #[error("a result names exactly the checks that were written")]
    OtherChecks,
    #[error("these checks were handed in before, so a new run needs a new commit")]
    SameChecks,
    #[error("the map cannot be written as JSON: {0}")]
    Map(#[from] serde_json::Error),
}

impl HandedIn {
    /// # Errors
    ///
    /// Returns an error when a detail is empty or below zero.
    pub fn parse(handed_in: HandIn) -> Result<Self, InvalidHandIn> {
        if handed_in.summary.is_empty() {
            Err(InvalidHandIn::NoSummary)
        } else if question(&handed_in.result).is_some_and(|asked| asked.has_blank()) {
            Err(InvalidHandIn::EmptyQuestion)
        } else if handed_in.model_answered.as_deref() == Some("") {
            Err(InvalidHandIn::NoModel)
        } else if handed_in.cost_micro_usd.is_some_and(|cost| cost < 0) {
            Err(InvalidHandIn::NegativeCost)
        } else {
            Ok(Self(handed_in))
        }
    }

    pub(super) const fn result(&self) -> &RunResult {
        &self.0.result
    }

    pub(super) fn summary(&self) -> &str {
        &self.0.summary
    }

    pub(super) fn model(&self) -> Option<&str> {
        self.0.model_answered.as_deref()
    }

    pub(super) const fn cost_micro_usd(&self) -> Option<i64> {
        self.0.cost_micro_usd
    }
}

/// What the hidden checks have to prove, and the checks that were written for it.
pub(super) struct Written {
    pub(super) covers: BTreeSet<Covered>,
    pub(super) checks: Vec<WrittenCheck>,
}

/// None for every other kind of result.
pub(super) fn plan(result: &RunResult) -> Option<IssuePlan> {
    if let RunResult::Planned {
        goal,
        covers,
        repos,
        map_change,
        blocked_by,
    } = result
    {
        Some(IssuePlan {
            goal: *goal,
            covers: covers.clone(),
            repos: repos.clone(),
            map_change: map_change.clone(),
            blocked_by: blocked_by.clone(),
        })
    } else {
        None
    }
}

/// None for every other kind of result.
pub(super) fn question(result: &RunResult) -> Option<RunQuestion<'_>> {
    if let RunResult::NeedsAnswer {
        question, options, ..
    } = result
    {
        Some(RunQuestion {
            text: question,
            options,
        })
    } else {
        None
    }
}

impl RunQuestion<'_> {
    fn has_blank(&self) -> bool {
        iter::once(self.text)
            .chain(self.options.iter().map(String::as_str))
            .any(|text| text.trim().is_empty())
    }
}

/// Each kind of run has its own result, so that a run that tried the checks cannot just
/// say that it passed.
pub(super) fn outcome(
    job: &Job,
    result: &RunResult,
    written: Option<&Written>,
) -> Result<Outcome, HandInError> {
    let passed = match (job, result) {
        (_, RunResult::Failed) => return Ok(Outcome::Failed),
        (_, RunResult::WrongCheck) => return Ok(Outcome::WrongCheck),
        (_, RunResult::Refused) => return Ok(Outcome::Broken(Cause::Refused)),
        (Job::Plan, RunResult::NeedsAnswer { code, .. }) if code.is_empty() => {
            return Ok(Outcome::NeedsAnswer(Output::Nothing));
        }
        (Job::Build { .. }, RunResult::NeedsAnswer { code, .. }) => {
            let head = commits(code).map_err(InvalidResult::from)?;
            return Ok(Outcome::NeedsAnswer(Output::Built(head)));
        }
        (Job::Plan, RunResult::Planned { .. })
        | (
            Job::TryAccess | Job::Judge { .. } | Job::Review { .. } | Job::LiveCheck,
            RunResult::Passed,
        ) => Output::Nothing,
        (Job::Build { .. }, RunResult::Built { code }) => {
            Output::Built(commits(code).map_err(InvalidResult::from)?)
        }
        (Job::WriteChecks { .. }, RunResult::ChecksWritten { commit, checks }) => {
            by_name(checks, |check| (&check.name, ()))?;
            Output::Checks(CommitHash::parse(&commit.0).map_err(InvalidResult::from)?)
        }
        (Job::TryChecks { .. }, RunResult::Tried { checks, mistakes }) => {
            let written = written.ok_or(NotAccepted::WrongResult)?;
            return Ok(tried(checks, mistakes, written)?);
        }
        (Job::Check { .. }, RunResult::Checked { results, map }) => {
            let written = written.ok_or(NotAccepted::WrongResult)?;
            let names = written.checks.iter().map(|check| check.name.clone());
            let results = by_name(results, |check| (&check.name, verdict(check.verdict)))?;
            let map = maps::version(map).map_err(InvalidResult::from)?;
            return Ok(check_outcome(
                &names.collect(),
                &results,
                map.map(Version::new),
            ));
        }
        _ => return Err(NotAccepted::WrongResult.into()),
    };
    Ok(Outcome::Passed(passed))
}

fn tried(
    checks: &[wire::TriedCheck],
    mistakes: &[wire::PlantedMistake],
    written: &Written,
) -> Result<Outcome, InvalidResult> {
    let mut verdicts = by_name(checks, |check| {
        (&check.name, (check.on_main, check.on_stub))
    })?;
    let mut trial = Trial {
        checks: Vec::new(),
        mistakes: mistakes.iter().map(mistake).collect(),
    };
    for check in &written.checks {
        let (on_main, on_stub) = verdicts
            .remove(&check.name)
            .ok_or(InvalidResult::OtherChecks)?;
        trial.checks.push(TriedCheck {
            name: check.name.clone(),
            proves: covered(&check.proves),
            kind: match check.kind {
                wire::CheckKind::New => CheckKind::New,
                wire::CheckKind::Guard => CheckKind::Guard,
            },
            on_main: verdict(on_main),
            on_stub: verdict(on_stub),
        });
    }
    if verdicts.is_empty() {
        Ok(trial.outcome(&written.covers))
    } else {
        Err(InvalidResult::OtherChecks)
    }
}

fn mistake(mistake: &wire::PlantedMistake) -> PlantedMistake {
    PlantedMistake {
        name: mistake.name.clone(),
        fate: match &mistake.fate {
            wire::Fate::CaughtBy { check } => Fate::CaughtBy(check.clone()),
            wire::Fate::Accepted { reason } => Fate::Accepted(reason.clone()),
            wire::Fate::Missed => Fate::Missed,
        },
    }
}

const fn verdict(verdict: wire::Verdict) -> Verdict {
    match verdict {
        wire::Verdict::Passed => Verdict::Passed,
        wire::Verdict::Failed => Verdict::Failed,
        wire::Verdict::Broken => Verdict::Broken,
    }
}

/// Two entries with one name could hide a failure behind a pass.
fn by_name<T, V>(
    items: &[T],
    named: impl Fn(&T) -> (&String, V),
) -> Result<BTreeMap<String, V>, InvalidResult> {
    let mut found = BTreeMap::new();
    for (name, value) in items.iter().map(named) {
        if found.insert(name.clone(), value).is_some() {
            return Err(InvalidResult::Repeated(name.clone()));
        }
    }
    Ok(found)
}
