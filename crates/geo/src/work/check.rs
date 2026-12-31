//! Runs the hidden checks here, against the product in the other pod.

use std::{
    env,
    fs::{self, Permissions},
    io,
    os::unix::fs::PermissionsExt as _,
    path::{Path, PathBuf},
    time::Duration,
};

use api::{
    checks::BuildAnswer,
    commits::CommitHash,
    maps::{MapDifference, UNTRUE_MAP},
    runs::{Assignment, CheckResult, HandIn, RunResult, Verdict},
};
use tokio::{process::Command, time::Instant};

use super::{Settings, WorkError, said};
use crate::{
    checkout::Checkout,
    product::{
        NoAnswer, NotesError, ProductPod,
        capture::{CaptureError, Captured, capture},
        folder::OwnFolder,
        unanswered,
    },
};

const CHECK_LIMIT: Duration = Duration::from_mins(10);
/// Left at the end, so that a failure that was found is still handed in.
const MARGIN: Duration = Duration::from_mins(2);
/// In characters, for the output of one check and for the whole summary.
const OUTPUT_LIMIT: usize = 2_000;
const SUMMARY_LIMIT: usize = 100_000;

pub(super) async fn check(
    settings: &Settings,
    assignment: &Assignment,
    address: &str,
    names: &[String],
    end: Instant,
) -> Result<HandIn, WorkError> {
    let (result, summary) = results(settings, assignment, address, names, end).await?;
    Ok(HandIn {
        result,
        summary: said(&summary.chars().take(SUMMARY_LIMIT).collect::<String>()),
        model_answered: None,
        cost_micro_usd: None,
    })
}

async fn results(
    settings: &Settings,
    assignment: &Assignment,
    address: &str,
    names: &[String],
    end: Instant,
) -> Result<(RunResult, String), WorkError> {
    let ([base], [head], Some(checks)) = (
        assignment.code.as_slice(),
        assignment.change.as_slice(),
        &assignment.checks,
    ) else {
        return Err(WorkError::Repos(assignment.code.len()));
    };
    let (parent, core, token) = (&settings.folder, &settings.address, &settings.token);
    let change = Checkout::fetch(parent, core, token, assignment.run, base, &head.commit).await?;
    // git can name a file of the checks, and this error goes to the log of the pod.
    let checks = Checkout::create(parent, core, token, assignment.run, checks, &checks.commit)
        .await
        .or(Err(WorkError::Checks))?;

    let map = match map_difference(change.folder(), &base.commit, &head.commit).await? {
        Ok(map) => map,
        Err(reason) => {
            let summary = format!("The map is not true for the code.\n\n{reason}");
            return Ok((RunResult::Failed, summary));
        }
    };
    let pod = ProductPod::new(address.to_owned())?;
    if let BuildAnswer::NotBuilt { errors } = pod.send_code(change.folder(), &head.commit).await? {
        let summary = format!("The product does not build.\n\n{errors}");
        return Ok((RunResult::Failed, summary));
    }

    let bench = Bench {
        parent: parent.clone(),
        program: checks.folder().join("check"),
        address: address.to_owned(),
        geo: env::current_exe().map_err(WorkError::Bench)?,
        end: end.checked_sub(MARGIN).unwrap_or(end),
    };
    let mut results = Vec::new();
    let mut reasons = Vec::new();
    for name in names {
        let (verdict, reason) = bench.run(name).await.map_err(WorkError::Bench)?;
        if verdict != Verdict::Passed {
            reasons.push(format!("{name}: {reason}"));
        }
        results.push(CheckResult {
            name: name.clone(),
            verdict,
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

struct Bench {
    parent: PathBuf,
    program: PathBuf,
    address: String,
    geo: PathBuf,
    end: Instant,
}

impl Bench {
    async fn run(&self, name: &str) -> io::Result<(Verdict, String)> {
        let left = self.end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Ok((Verdict::Broken, "no time was left for it".to_owned()));
        }
        let folder = OwnFolder::create(&self.parent)?;
        let folder = folder.path();
        let (notes, product) = (folder.join("notes"), folder.join("product"));
        let (start, temporary) = (folder.join("check"), folder.join("tmp"));
        fs::write(&notes, "")?;
        fs::create_dir(&start)?;
        fs::create_dir(&temporary)?;
        // A script, so that a check can start it without any variable.
        let stand_in = format!(
            "#!/bin/sh\nexec '{}' call-product --product '{}' --notes '{}' --folder '{}' -- \"$@\"\n",
            self.geo.display(),
            self.address,
            notes.display(),
            temporary.display(),
        );
        fs::write(&product, stand_in)?;
        fs::set_permissions(&product, Permissions::from_mode(0o755))?;

        let mut command = Command::new(&self.program);
        command
            .arg(name)
            .current_dir(&start)
            .env("PRODUCT_COMMAND", &product)
            .env("TMPDIR", &temporary);
        let ended = capture(command, b"", CHECK_LIMIT.min(left)).await;
        Ok(verdict(&unanswered(&notes), &ended))
    }
}

/// What the notes say counts first, because a check can expect that the product refuses something.
fn verdict(
    notes: &Result<Vec<NoAnswer>, NotesError>,
    ended: &Result<Captured, CaptureError>,
) -> (Verdict, String) {
    let open = match notes {
        Ok(open) => open.as_slice(),
        Err(error) => return (Verdict::Broken, format!("{error}\n{}", said_by(ended))),
    };
    for verdict in [Verdict::Broken, Verdict::Failed] {
        if let Some(why) = open.iter().find(|why| shows(why) == Some(verdict)) {
            return (verdict, why.to_string());
        }
    }
    let code = ended.as_ref().ok().and_then(|ended| ended.status.code());
    match (code, open.first()) {
        (Some(0 | 1), Some(abandoned)) => (Verdict::Failed, abandoned.to_string()),
        (Some(0), None) => (Verdict::Passed, said_by(ended)),
        (Some(1), None) => (Verdict::Failed, said_by(ended)),
        _ => (Verdict::Broken, said_by(ended)),
    }
}

/// An abandoned question shows nothing alone, because the check may have crashed.
const fn shows(why: &NoAnswer) -> Option<Verdict> {
    match why {
        NoAnswer::Unreachable { .. } | NoAnswer::Unasked { .. } => Some(Verdict::Broken),
        NoAnswer::Crashed | NoAnswer::TookTooLong | NoAnswer::Refused { .. } => {
            Some(Verdict::Failed)
        }
        NoAnswer::Abandoned => None,
    }
}

fn said_by(ended: &Result<Captured, CaptureError>) -> String {
    let ended = match ended {
        Ok(ended) => ended,
        Err(error) => return error.to_string(),
    };
    let output = [ended.output.as_slice(), &ended.errors].concat();
    let output: Vec<char> = String::from_utf8_lossy(&output).chars().collect();
    let start = output.len().saturating_sub(OUTPUT_LIMIT);
    let end: String = output.iter().skip(start).collect();
    format!("{}\n{end}", ended.status)
}
