//! Runs the hidden checks here, against the product in the other pod, and compares maps.

use std::path::Path;

use api::{
    checks::BuildAnswer,
    commits::{CommitHash, RepoCommit},
    maps::{MapDifference, UNTRUE_MAP},
    runs::{Assignment, CheckResult, HandIn, Job, RunResult, Verdict},
};
use tokio::{process::Command, time::Instant};

mod bench;
mod trial;

use self::bench::Bench;
use super::{Settings, WorkError, said};
use crate::checkout::Checkout;

/// In characters.
const SUMMARY_LIMIT: usize = 100_000;

pub(super) async fn check(
    settings: &Settings,
    assignment: &Assignment,
    address: &str,
    names: &[String],
    end: Instant,
) -> Result<HandIn, WorkError> {
    let (result, summary) = results(settings, assignment, address, names, end).await?;
    Ok(hand_in(result, &summary))
}

/// Compares only the maps. No code of the change runs.
pub(super) async fn compare(
    settings: &Settings,
    assignment: &Assignment,
) -> Result<HandIn, WorkError> {
    let (Job::Compare, [start], [head]) = (
        assignment.job,
        assignment.code.as_slice(),
        assignment.change.as_slice(),
    ) else {
        return Err(WorkError::Repos(assignment.code.len()));
    };
    let (parent, core, token) = (&settings.folder, &settings.address, &settings.token);
    let run = assignment.run;
    let product = Checkout::fetch(parent, core, token, run, start, &head.commit).await?;
    Ok(
        match map_difference(product.folder(), &start.commit, &head.commit).await? {
            Ok(map) => hand_in(RunResult::Compared { map }, "The map is true for the code."),
            Err(reason) => hand_in(RunResult::Failed, &untrue(&reason)),
        },
    )
}

fn hand_in(result: RunResult, summary: &str) -> HandIn {
    HandIn {
        result,
        summary: said(&summary.chars().take(SUMMARY_LIMIT).collect::<String>()),
        model_answered: None,
        cost_micro_usd: None,
    }
}

fn untrue(reason: &str) -> String {
    format!("The map is not true for the code.\n\n{reason}")
}

async fn results(
    settings: &Settings,
    assignment: &Assignment,
    address: &str,
    names: &[String],
    end: Instant,
) -> Result<(RunResult, String), WorkError> {
    let ([start], Some(checks)) = (assignment.code.as_slice(), &assignment.checks) else {
        return Err(WorkError::Repos(assignment.code.len()));
    };
    let head = match (assignment.job, assignment.change.as_slice()) {
        (Job::Check, [head]) => Some(head),
        (Job::TryChecks, []) => None,
        _ => return Err(WorkError::OtherJob),
    };
    let (parent, core, token) = (&settings.folder, &settings.address, &settings.token);
    let to_read = &head.unwrap_or(start).commit;
    let product = Checkout::fetch(parent, core, token, assignment.run, start, to_read).await?;
    // git can name a file of the checks, and this error goes to the log of the pod.
    let checks = Checkout::create(parent, core, token, assignment.run, checks, &checks.commit)
        .await
        .or(Err(WorkError::Checks))?;
    let bench = Bench::new(parent, checks.folder(), address, end)?;
    match head {
        Some(head) => prove(&bench, product.folder(), start, head, names).await,
        None => {
            trial::run(
                &bench,
                product.folder(),
                &start.commit,
                checks.folder(),
                names,
            )
            .await
        }
    }
}

async fn prove(
    bench: &Bench,
    repo: &Path,
    base: &RepoCommit,
    head: &RepoCommit,
    names: &[String],
) -> Result<(RunResult, String), WorkError> {
    let map = match map_difference(repo, &base.commit, &head.commit).await? {
        Ok(map) => map,
        Err(reason) => return Ok((RunResult::Failed, untrue(&reason))),
    };
    if let BuildAnswer::NotBuilt { errors } = bench.build(repo, &head.commit).await? {
        let summary = format!("The product does not build.\n\n{errors}");
        return Ok((RunResult::Failed, summary));
    }

    let mut results = Vec::new();
    let mut reasons = Vec::new();
    for found in bench.run(names).await? {
        if found.verdict != Verdict::Passed {
            reasons.push(format!("{}: {}", found.name, found.reason));
        }
        results.push(CheckResult {
            name: found.name,
            verdict: found.verdict,
        });
    }
    let summary = if reasons.is_empty() {
        "Every hidden check passed.".to_owned()
    } else {
        reasons.join("\n\n")
    };
    Ok((RunResult::Checked { results, map }, summary))
}

/// Reads both commits as data. The inner error says why the map of the later one is not true.
async fn map_difference(
    repo: &Path,
    base: &CommitHash,
    head: &CommitHash,
) -> Result<Result<Vec<MapDifference>, String>, WorkError> {
    let output = Command::new("geonosis")
        .args(["map", "diff", &base.0, &head.0])
        .current_dir(repo)
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|error| WorkError::NoMap(error.to_string()))?;
    let errors = || String::from_utf8_lossy(&output.stderr).into_owned();
    if output.status.success() {
        serde_json::from_slice(&output.stdout)
            .map(Ok)
            .map_err(|error| WorkError::NoMap(error.to_string()))
    } else if output.status.code() == Some(UNTRUE_MAP.into()) {
        Ok(Err(errors()))
    } else {
        Err(WorkError::NoMap(errors()))
    }
}
