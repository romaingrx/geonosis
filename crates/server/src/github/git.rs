//! The git protocol of GitHub, for commits that a pod fetches or pushes.

use std::time::Duration;

use kernel::{commits::CommitHash, repos::Repo};
use octocrab::secrecy::ExposeSecret as _;
use reqwest::{
    Body, Response,
    header::{ACCEPT, CONTENT_TYPE},
};
use serde::Deserialize;

use super::{GitHub, GitHubError, Refusal};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
pub(crate) enum GitService {
    #[serde(rename = "git-upload-pack")]
    UploadPack,
    #[serde(rename = "git-receive-pack")]
    ReceivePack,
}

impl GitService {
    pub(crate) const fn name(self) -> &'static str {
        match self {
            Self::UploadPack => "git-upload-pack",
            Self::ReceivePack => "git-receive-pack",
        }
    }
}

impl GitHub {
    pub(crate) async fn tip(
        &self,
        repo: &Repo,
        branch: &str,
    ) -> Result<Option<CommitHash>, GitHubError> {
        let start = format!("heads/{branch}");
        let found = self.repository(repo)?.refs_starting_with(&start).await?;
        let name = format!("refs/{start}");
        Ok(found
            .into_iter()
            .find_map(|(found, commit)| (found == name).then_some(commit)))
    }

    pub(crate) async fn contains(
        &self,
        repo: &Repo,
        head: &CommitHash,
        commit: &CommitHash,
    ) -> Result<bool, GitHubError> {
        self.repository(repo)?.contains(head.as_str(), commit).await
    }

    /// The limit also counts the time to read the answer.
    pub(crate) async fn git(
        &self,
        repo: &Repo,
        service: GitService,
        body: Body,
        limit: Duration,
    ) -> Result<Response, GitHubError> {
        let repository = self.repository(repo)?;
        let token = repository.token().await?;
        let service = service.name();
        let answer = repository
            .git
            .post(format!("{}/{service}", repository.clone_url))
            .basic_auth("x-access-token", Some(token.expose_secret()))
            .header(CONTENT_TYPE, format!("application/x-{service}-request"))
            .header(ACCEPT, format!("application/x-{service}-result"))
            .header("git-protocol", "version=2")
            .timeout(limit)
            .body(body)
            .send()
            .await?;
        let status = answer.status();
        if status.is_success() {
            Ok(answer)
        } else {
            Err(GitHubError::Refused {
                refusal: Refusal::of(status.as_u16()),
                message: status.canonical_reason().unwrap_or_default().to_owned(),
            })
        }
    }
}
