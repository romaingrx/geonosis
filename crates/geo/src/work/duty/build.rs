use api::{
    commits::{BuiltPart, CommitHash},
    repos::RepoName,
    runs::RunResult,
};
use serde::Deserialize;
use utoipa::ToSchema;

use crate::{checkout::Checkout, work::WorkError};

/// The change that you built.
#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct Build {
    /// What you did and what you decided, in a few sentences.
    summary: String,
    /// The parts of the change, in the order in which they land. Empty when it lands as one.
    #[schema(inline)]
    parts: Vec<Part>,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
struct Part {
    /// What this part does, in one short line.
    #[schema(min_length = 1, max_length = 200)]
    title: String,
    /// The last commit of this part. The next part starts there.
    #[schema(inline)]
    commit: CommitHash,
}

impl Build {
    pub(super) async fn finish(
        self,
        checkout: &Checkout,
        repo: &RepoName,
    ) -> Result<(RunResult, String), WorkError> {
        let Self { summary, parts } = self;
        Ok(match checkout.push().await? {
            Ok(newest) => {
                let built = |title, commit| BuiltPart {
                    repo: repo.clone(),
                    commit,
                    title,
                };
                let code = if parts.is_empty() {
                    vec![built(None, newest)]
                } else {
                    let parts = parts.into_iter();
                    parts
                        .map(|part| built(Some(part.title), part.commit))
                        .collect()
                };
                (RunResult::Built { code }, summary)
            }
            Err(unfinished) => (RunResult::Failed, format!("{unfinished}\n\n{summary}")),
        })
    }
}
