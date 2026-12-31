//! Starts each check in a folder of its own, and says what it found.

use std::{
    env,
    fs::{self, Permissions},
    io,
    os::unix::fs::PermissionsExt as _,
    path::{Path, PathBuf},
    time::Duration,
};

use api::{checks::BuildAnswer, commits::CommitHash, runs::Verdict};
use tokio::{process::Command, time::Instant};

use super::super::WorkError;
use crate::product::{
    NoAnswer, NotesError, ProductPod,
    capture::{CaptureError, Captured, capture},
    folder::OwnFolder,
    unanswered,
};

const CHECK_LIMIT: Duration = Duration::from_mins(10);
/// Left at the end, so that a failure that was found is still handed in.
const MARGIN: Duration = Duration::from_mins(2);
/// In characters, for the output of one check.
const OUTPUT_LIMIT: usize = 2_000;

pub(super) struct Bench {
    parent: PathBuf,
    program: PathBuf,
    address: String,
    pod: ProductPod,
    geo: PathBuf,
    end: Instant,
}

pub(super) struct Found {
    pub(super) name: String,
    pub(super) verdict: Verdict,
    pub(super) reason: String,
    pub(super) interruption: Option<Interruption>,
}

/// With one of these, the verdict says nothing about the check.
pub(super) enum Interruption {
    NoProduct,
    NoTime,
}

impl Bench {
    pub(super) fn new(
        parent: &Path,
        checks: &Path,
        address: &str,
        end: Instant,
    ) -> Result<Self, WorkError> {
        Ok(Self {
            parent: parent.to_owned(),
            program: checks.join("check"),
            address: address.to_owned(),
            pod: ProductPod::new(address.to_owned())?,
            geo: env::current_exe().map_err(WorkError::Bench)?,
            end: end.checked_sub(MARGIN).unwrap_or(end),
        })
    }

    /// From now on, the checks run against this commit.
    pub(super) async fn build(
        &self,
        repo: &Path,
        commit: &CommitHash,
    ) -> Result<BuildAnswer, WorkError> {
        Ok(self.pod.send_code(repo, commit).await?)
    }

    pub(super) async fn run(&self, names: &[String]) -> Result<Vec<Found>, WorkError> {
        let mut all = Vec::new();
        for name in names {
            all.push(self.run_one(name).await.map_err(WorkError::Bench)?);
        }
        Ok(all)
    }

    async fn run_one(&self, name: &str) -> io::Result<Found> {
        let left = self.end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Ok(Found {
                name: name.to_owned(),
                verdict: Verdict::Broken,
                reason: "no time was left for it".to_owned(),
                interruption: Some(Interruption::NoTime),
            });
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
        let notes = unanswered(&notes);
        let (verdict, reason) = verdict(&notes, &ended);
        let is_unreachable = notes.is_ok_and(|open| {
            open.iter()
                .any(|why| matches!(why, NoAnswer::Unreachable { .. }))
        });
        let interruption = if is_unreachable {
            Some(Interruption::NoProduct)
        } else if left < CHECK_LIMIT && matches!(ended, Err(CaptureError::TookTooLong)) {
            Some(Interruption::NoTime)
        } else {
            None
        };
        Ok(Found {
            name: name.to_owned(),
            verdict,
            reason,
            interruption,
        })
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
    let end = end_of(&String::from_utf8_lossy(&output), OUTPUT_LIMIT);
    format!("{}\n{end}", ended.status)
}

/// The last characters, because a program names its problem at the end.
pub(super) fn end_of(text: &str, limit: usize) -> String {
    let start = text.chars().count().saturating_sub(limit);
    text.chars().skip(start).collect()
}
