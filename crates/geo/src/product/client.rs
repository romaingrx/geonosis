use std::{fs, io, path::Path, time::Duration};

use api::{
    checks::{Answer, BuildAnswer, Question},
    commits::CommitHash,
};
use backon::Retryable as _;
use reqwest::{Client, RequestBuilder, StatusCode, redirect::Policy};
use serde::de::DeserializeOwned;
use thiserror::Error;

use super::{BUILD_LIMIT, MESSAGE_LIMIT, QUESTION_LIMIT, SENT};
use crate::{
    checkout::{GitError, git},
    patience::PATIENCE,
};

/// The pod stops the work itself, and has to send its answer after that.
const ANSWER_MARGIN: Duration = Duration::from_mins(1);
/// Short, so that a check does not give up before it is clear that nobody answers.
const CONNECT_LIMIT: Duration = Duration::from_secs(10);

/// The pod with the product, seen from the pod with the checks.
#[derive(Clone, Debug)]
pub struct ProductPod {
    http: Client,
    address: String,
}

#[derive(Debug, Error)]
pub enum ProductError {
    #[error("cannot pack the code")]
    Pack(#[from] GitError),
    #[error("cannot read the packed code")]
    Read(#[from] io::Error),
    #[error("the pod of the product does not answer")]
    Silent(#[from] reqwest::Error),
    #[error("the pod of the product answered with {status}: {message}")]
    Failed { status: StatusCode, message: String },
    #[error("the answer is too large")]
    TooLarge,
    #[error("nobody can read the answer: {0}")]
    Unreadable(#[from] serde_json::Error),
}

impl ProductPod {
    /// `address` is where the pod answers, such as `http://10.42.0.7:4003`.
    ///
    /// # Errors
    ///
    /// Returns an error when no request can be made at all.
    pub fn new(address: String) -> Result<Self, ProductError> {
        // The product could send a question on to another pod.
        let http = Client::builder()
            .redirect(Policy::none())
            .connect_timeout(CONNECT_LIMIT)
            .build()?;
        Ok(Self { http, address })
    }

    /// Lets the pod build this commit, from now on for every question. Waits for a pod that has
    /// just started.
    ///
    /// # Errors
    ///
    /// Returns an error when the code did not reach the pod, which says nothing about the code.
    pub async fn send_code(
        &self,
        repo: &Path,
        commit: &CommitHash,
    ) -> Result<BuildAnswer, ProductError> {
        git(repo, &["update-ref", SENT, &commit.0]).await?;
        let git_folder = git(repo, &["rev-parse", "--absolute-git-dir"]).await?;
        let file = format!("{git_folder}/sent.bundle");
        git(repo, &["bundle", "create", "--quiet", &file, SENT]).await?;
        let bundle = fs::read(&file)?;
        fs::remove_file(&file)?;

        let address = format!("{}/code/{}", self.address, commit.0);
        let limit = BUILD_LIMIT.saturating_add(ANSWER_MARGIN);
        let call = async || {
            let request = self.http.put(&address).timeout(limit);
            answer(request.body(bundle.clone())).await
        };
        call.retry(PATIENCE)
            .when(|error| matches!(error, ProductError::Silent(cause) if cause.is_connect()))
            .await
    }

    /// # Errors
    ///
    /// Returns an error when the pod gave no answer, which says nothing about the product.
    pub async fn ask(&self, question: &Question) -> Result<Answer, ProductError> {
        let request = self.http.post(format!("{}/question", self.address));
        let limit = QUESTION_LIMIT.saturating_add(ANSWER_MARGIN);
        answer(request.json(question).timeout(limit)).await
    }
}

/// Never reads more than the largest answer, whatever the product sends.
async fn answer<T: DeserializeOwned>(request: RequestBuilder) -> Result<T, ProductError> {
    let mut response = request.send().await?;
    let status = response.status();
    let mut body = Vec::new();
    while let Some(part) = response.chunk().await? {
        body.extend_from_slice(&part);
        if body.len() > MESSAGE_LIMIT {
            return Err(ProductError::TooLarge);
        }
    }
    if status.is_success() {
        Ok(serde_json::from_slice(&body)?)
    } else {
        let message = String::from_utf8_lossy(&body).into_owned();
        Err(ProductError::Failed { status, message })
    }
}
