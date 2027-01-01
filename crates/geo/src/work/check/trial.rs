//! Tries new checks before anybody builds: on main, where the feature is missing, and on a stub,
//! where it is there but does nothing useful.

use std::path::Path;

use api::{
    checks::BuildAnswer,
    commits::CommitHash,
    runs::{RunResult, TriedCheck},
};

use super::{
    super::WorkError,
    bench::{Bench, Found, Interruption, end_of},
};
use crate::checkout::{GitError, git};

const STUB: &str = "stub.patch";
/// In characters. The next author of the checks reads at most 10,000.
const ERRORS_LIMIT: usize = 8_000;

pub(super) async fn run(
    bench: &Bench,
    repo: &Path,
    main: &CommitHash,
    checks: &Path,
    names: &[String],
) -> Result<(RunResult, String), WorkError> {
    // Builds the stub in the index, so that no file of the product is checked out here.
    git(repo, &["read-tree", &main.0]).await?;
    let patch = checks.join(STUB);
    match git(repo, &["apply", "--cached", &patch.to_string_lossy()]).await {
        Err(GitError::Failed { message, .. }) => {
            let summary = format!("`{STUB}` does not apply.\n\n{message}");
            return Ok((RunResult::Failed, summary));
        }
        applied => applied?,
    };
    let tree = git(repo, &["write-tree"]).await?;
    let stub = git(repo, &["commit-tree", "-p", &main.0, "-m", "Stub", &tree]).await?;
    let stub = CommitHash(stub);

    if let BuildAnswer::NotBuilt { errors } = bench.build(repo, main).await? {
        return Err(WorkError::Main(errors));
    }
    let on_main = answered(bench.run(names).await?)?;
    if let BuildAnswer::NotBuilt { errors } = bench.build(repo, &stub).await? {
        let errors = end_of(&errors, ERRORS_LIMIT);
        let summary = format!("The product does not build with `{STUB}`.\n\n{errors}");
        return Ok((RunResult::Failed, summary));
    }
    let on_stub = answered(bench.run(names).await?)?;

    let mut tried = Vec::new();
    let mut summary = Vec::new();
    for (before, after) in on_main.into_iter().zip(on_stub) {
        summary.push(format!("{} on main: {}", before.name, before.reason));
        summary.push(format!("{} on the stub: {}", after.name, after.reason));
        tried.push(TriedCheck {
            name: before.name,
            on_main: before.verdict,
            on_stub: after.verdict,
        });
    }
    let result = RunResult::Tried {
        checks: tried,
        mistakes: Vec::new(),
    };
    Ok((result, summary.join("\n\n")))
}

/// The checks are not at fault when the pod or the time is gone.
fn answered(all: Vec<Found>) -> Result<Vec<Found>, WorkError> {
    match all.iter().find_map(|found| found.interruption.as_ref()) {
        Some(Interruption::NoProduct) => Err(WorkError::NoProduct),
        Some(Interruption::NoTime) => Err(WorkError::Late),
        None => Ok(all),
    }
}
