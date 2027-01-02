//! What a result says about the work. The run that sends it never decides that itself.

use std::collections::{BTreeMap, BTreeSet};

use api::{
    issues::IssuePlan,
    maps::{self, MapDifference},
    runs::{self as wire, HandIn, RunResult, WrittenCheck},
};
use kernel::{
    approvals::Version,
    commits::{CommitHash, InvalidCommitHash},
    criteria::Covered,
    issues::{InvalidTitle, Title},
    proofs::{CheckKind, Fate, PlantedMistake, Trial, TriedCheck, Verdict, check_outcome},
    runs::{Cause, Job, NotAccepted, Outcome, Output},
};
use thiserror::Error;

use super::HandInError;
use crate::{
    maps::{InvalidName, check_names},
    wire::{InvalidCommits, covered, parts},
};

/// What a run hands in, with details that can be true.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HandedIn(HandIn);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidHandIn {
    #[error("a result needs a summary")]
    NoSummary,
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
    #[error("a part has no title that can be used: {0}")]
    Title(#[from] InvalidTitle),
    #[error("the check `{0}` is there twice")]
    Repeated(String),
    #[error("the name of a check is a letter or digit, and then up to 63 of these, `-` and `_`")]
    CheckName,
    #[error("a result names exactly the checks that were written")]
    OtherChecks,
    #[error("these checks were handed in before, so a new run needs a new commit")]
    SameChecks,
    #[error("the map cannot be written as JSON: {0}")]
    Map(#[from] serde_json::Error),
    #[error(transparent)]
    Name(#[from] InvalidName),
}

impl HandedIn {
    /// # Errors
    ///
    /// Returns an error when a detail is empty or below zero.
    pub fn parse(handed_in: HandIn) -> Result<Self, InvalidHandIn> {
        if handed_in.summary.is_empty() {
            Err(InvalidHandIn::NoSummary)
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

/// What is known about a run that ended, next to its outcome.
#[derive(Clone, Copy)]
pub(crate) enum Said<'a> {
    HandedIn(&'a HandedIn),
    /// The code host said it.
    Seen(&'a str),
}

impl<'a> Said<'a> {
    pub(super) fn summary(self) -> &'a str {
        match self {
            Self::HandedIn(handed_in) => handed_in.summary(),
            Self::Seen(summary) => summary,
        }
    }

    pub(super) const fn handed_in(self) -> Option<&'a HandedIn> {
        match self {
            Self::HandedIn(handed_in) => Some(handed_in),
            Self::Seen(_) => None,
        }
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
        covers,
        repos,
        map_change,
        blocked_by,
    } = result
    {
        Some(IssuePlan {
            covers: covers.clone(),
            repos: repos.clone(),
            map_change: map_change.clone(),
            blocked_by: blocked_by.clone(),
        })
    } else {
        None
    }
}

/// Those of the parts of a build, in order.
pub(super) fn titles(result: &RunResult) -> Result<Vec<Option<Title>>, InvalidResult> {
    let RunResult::Built { code } = result else {
        return Ok(Vec::new());
    };
    let titles = code.iter().map(|part| part.title.as_deref());
    titles
        .map(|title| Ok(title.map(Title::parse).transpose()?))
        .collect()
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
        (_, RunResult::BrokeOff) => return Ok(Outcome::Broken(Cause::BrokeOff)),
        (Job::Plan, RunResult::Planned { .. })
        | (Job::Review { .. } | Job::LiveCheck, RunResult::Passed) => Output::Nothing,
        (Job::Build { .. }, RunResult::Built { code }) => {
            Output::Built(parts(code).map_err(InvalidResult::from)?)
        }
        (Job::WriteChecks { .. }, RunResult::ChecksWritten { commit, checks }) => {
            by_name(checks, |check| (&check.name, ()))?;
            check_simple(checks)?;
            Output::Checks(CommitHash::parse(&commit.0).map_err(InvalidResult::from)?)
        }
        (Job::TryChecks { .. }, RunResult::Tried { checks, mistakes }) => {
            let written = written.ok_or(NotAccepted::WrongResult)?;
            return Ok(trial(checks, mistakes, written)?.outcome(&written.covers));
        }
        (Job::Compare { .. }, RunResult::Compared { map }) => Output::Map(map_version(map)?),
        (Job::Check { .. }, RunResult::Checked { results, map }) => {
            let written = written.ok_or(NotAccepted::WrongResult)?;
            let names = written.checks.iter().map(|check| check.name.clone());
            let results = by_name(results, |check| (&check.name, verdict(check.verdict)))?;
            return Ok(check_outcome(&names.collect(), &results, map_version(map)?));
        }
        _ => return Err(NotAccepted::WrongResult.into()),
    };
    Ok(Outcome::Passed(passed))
}

fn map_version(map: &[MapDifference]) -> Result<Option<Version>, InvalidResult> {
    check_names(map)?;
    Ok(maps::version(map)?.map(Version::new))
}

/// What a trial of these checks found.
pub(super) fn trial(
    checks: &[wire::TriedCheck],
    mistakes: &[wire::PlantedMistake],
    written: &Written,
) -> Result<Trial, InvalidResult> {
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
        Ok(trial)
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

/// A name is an argument of the program `check`, and stands in a prompt.
fn check_simple(checks: &[WrittenCheck]) -> Result<(), InvalidResult> {
    let is_simple = |name: &str| {
        name.len() <= 64
            && name.starts_with(|first: char| first.is_ascii_alphanumeric())
            && name
                .chars()
                .all(|one| one.is_ascii_alphanumeric() || matches!(one, '-' | '_'))
    };
    if checks.iter().all(|check| is_simple(&check.name)) {
        Ok(())
    } else {
        Err(InvalidResult::CheckName)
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
