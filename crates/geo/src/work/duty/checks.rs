use api::runs::{CheckKind, RunResult, WrittenCheck};
use serde::Deserialize;
use utoipa::ToSchema;

use super::Criterion;
use crate::{
    checkout::{Checkout, Unfinished},
    work::WorkError,
};

/// The hidden checks that you wrote.
#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct Checks {
    /// What you wrote and what you decided, in a few sentences.
    summary: String,
    #[schema(inline, min_items = 1)]
    checks: Vec<Check>,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
struct Check {
    /// The name that the program `check` takes.
    #[schema(pattern = "^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")]
    name: String,
    /// The criteria that it proves.
    #[schema(inline)]
    proves: Vec<Criterion>,
    #[schema(inline)]
    kind: CheckKind,
}

impl Checks {
    pub(super) async fn finish(
        self,
        checkout: &Checkout,
    ) -> Result<(RunResult, String), WorkError> {
        let commit = checkout.push().await??;
        if commit == *checkout.base() {
            return Err(Unfinished::NoCommit.into());
        }
        let checks = self.checks.into_iter().map(|check| WrittenCheck {
            name: check.name,
            proves: check.proves.into_iter().map(Criterion::covered).collect(),
            kind: check.kind,
        });
        let written = RunResult::ChecksWritten {
            commit,
            checks: checks.collect(),
        };
        Ok((written, self.summary))
    }
}
