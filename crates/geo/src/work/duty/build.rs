use api::{commits::RepoCommit, repos::RepoName, runs::RunResult};

use crate::{checkout::Checkout, work::WorkError};

pub(super) async fn build(
    checkout: &Checkout,
    repo: &RepoName,
    answer: &str,
) -> Result<(RunResult, String), WorkError> {
    Ok(match checkout.finished().await? {
        Ok(commit) => {
            checkout.push(&commit).await?;
            let built = RepoCommit {
                repo: repo.clone(),
                commit,
            };
            (RunResult::Built { code: vec![built] }, answer.to_owned())
        }
        Err(unfinished) => (RunResult::Failed, format!("{unfinished}\n\n{answer}")),
    })
}
