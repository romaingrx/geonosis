use std::{error::Error as _, iter, time::Duration};

use api::{errors::ErrorCode, runs};
use axum::{
    Router,
    body::Body,
    extract::FromRequestParts,
    http::{
        header::{CACHE_CONTROL, CONTENT_TYPE},
        request::Parts,
    },
    middleware::from_fn,
    response::{IntoResponse as _, Response},
    routing::{get, post},
};
use futures_util::{
    StreamExt as _, TryStreamExt as _,
    stream::{self, BoxStream},
};
use kernel::{
    commits::CommitHash,
    repos::{InvalidRepo, Repo},
    runs::Run,
};
use serde::Deserialize;
use thiserror::Error;
use tokio::time::{Instant, error::Elapsed, timeout};

use super::{
    packets::{DELIMITER, FLUSH, error, packet, refused_push},
    push::{Command, PushError, REPORT, Sent},
};
use crate::{
    github::{GitHub, GitHubError, GitService},
    http::{Failure, Path, Query, REQUEST_LIMIT, limit_time},
    keys::Key as _,
    moments,
    runs::Own,
    state::Pods,
};

const TIME_LIMIT: Duration = Duration::from_mins(10);
const SIZE_LIMIT: usize = 500 * 1024 * 1024;
/// How long a push goes on before core looks again if its run is still at work.
const TRUST: Duration = Duration::from_secs(1);

pub(crate) fn routes() -> Router<Pods> {
    Router::new()
        .route(
            "/git/{owner}/{name}/info/refs",
            get(announce).layer(from_fn(limit_time)),
        )
        .route("/git/{owner}/{name}/git-upload-pack", post(fetch))
        .route("/git/{owner}/{name}/git-receive-pack", post(push))
}

struct Code {
    own: Own,
    run: Run,
    seen: Instant,
    repo: Repo,
    github: GitHub,
    limit: Duration,
}

#[derive(Debug, Error)]
enum GitCallError {
    #[error(transparent)]
    Repo(#[from] InvalidRepo),
    #[error("this run may not do this in this repo")]
    NotAllowed,
    #[error("a git request did not end in time")]
    Late(#[from] Elapsed),
    #[error(transparent)]
    Push(#[from] PushError),
    #[error(transparent)]
    GitHub(#[from] GitHubError),
}

impl FromRequestParts<Pods> for Code {
    type Rejection = Failure;

    async fn from_request_parts(parts: &mut Parts, state: &Pods) -> Result<Self, Failure> {
        let Path((owner, name)) =
            Path::<(String, String)>::from_request_parts(parts, state).await?;
        let repo = Repo::parse(&format!("{owner}/{name}")).map_err(GitCallError::from)?;
        let now = moments::now()?;
        let seen = Instant::now();
        let find = async {
            let own = Own::from_request_parts(parts, state).await?;
            let run = own.open(now).await?;
            Ok::<_, Failure>((own, run))
        };
        let (own, run) = timeout(REQUEST_LIMIT, find)
            .await
            .map_err(GitCallError::from)??;
        let left = Duration::from_secs(run.expires_at.0.saturating_sub(now.0));
        Ok(Self {
            own,
            run,
            seen,
            repo,
            github: state.github.clone(),
            limit: left.min(TIME_LIMIT),
        })
    }
}

impl Code {
    fn readable(&self) -> Result<CommitHash, GitCallError> {
        self.run
            .may_read(&self.repo, self.own.product.checks_repo())
            .ok_or(GitCallError::NotAllowed)
    }

    fn writable(&self) -> Result<String, GitCallError> {
        if self
            .run
            .may_write(&self.repo, self.own.product.checks_repo())
        {
            Ok(runs::branch(self.run.id.uuid()))
        } else {
            Err(GitCallError::NotAllowed)
        }
    }

    async fn ask(
        &self,
        service: GitService,
        body: reqwest::Body,
    ) -> Result<reqwest::Response, GitHubError> {
        self.github.git(&self.repo, service, body, self.limit).await
    }
}

fn full_name(branch: &str) -> String {
    format!("refs/heads/{branch}")
}

#[derive(Deserialize)]
struct Asked {
    service: GitService,
}

/// What git asks first. For a fetch, core names no branch, because the pod knows its commit.
async fn announce(code: Code, Query(Asked { service }): Query<Asked>) -> Result<Response, Failure> {
    let refs = match service {
        GitService::UploadPack => {
            code.readable()?;
            ["version 2\n", "fetch\n", "object-format=sha1\n"]
                .map(packet)
                .concat()
        }
        GitService::ReceivePack => {
            let branch = code.writable()?;
            let start = code.readable()?;
            match code.github.tip(&code.repo, &branch).await {
                Ok(tip) => {
                    // git sends only what is not under one of these.
                    let start = packet(&format!("{} .have\0{REPORT}\n", start.as_str()));
                    let name = full_name(&branch);
                    let tip = tip.map(|tip| packet(&format!("{} {name}\n", tip.as_str())));
                    [start, tip.unwrap_or_default()].concat()
                }
                Err(refused) => error(&lasting(refused)?),
            }
        }
    };
    let service = service.name();
    let first = packet(&format!("# service={service}\n"));
    let answer = [&first, FLUSH, &refs, FLUSH].concat();
    Ok(answer_of(&format!("{service}-advertisement"), answer))
}

/// Gives the commit that the run starts from, whatever the pod asks for.
async fn fetch(code: Code) -> Result<Response, Failure> {
    let start = code.readable()?;
    let question = [
        &packet("command=fetch\n"),
        &packet("object-format=sha1\n"),
        DELIMITER,
        &packet("no-progress\n"),
        &packet("ofs-delta\n"),
        &packet(&format!("want {}\n", start.as_str())),
        &packet("done\n"),
        FLUSH,
    ]
    .concat();
    let body = match code.ask(GitService::UploadPack, question.into()).await {
        Ok(answer) => Body::from_stream(answer.bytes_stream()),
        Err(refused) => error(&lasting(refused)?).into(),
    };
    Ok(answer_of("git-upload-pack-result", body))
}

async fn push(code: Code, body: Body) -> Result<Response, Failure> {
    let branch = code.writable()?;
    let name = full_name(&branch);
    let sent = Sent::new(body.into_data_stream().map_ok(Vec::from));
    let refused = async |asked: &str, reason: &str| {
        sent.skip_rest().await?;
        Ok(refused_push(asked, reason).into())
    };
    let answer = async {
        let start = match sent.command(&name).await? {
            Command::Empty => return Ok(Body::empty()),
            Command::Refused(other) => {
                let reason = format!("a run can only push a commit to {branch}");
                return refused(&other, &reason).await;
            }
            Command::Allowed(start) => start,
        };
        let pushing = Pushing {
            own: code.own.clone(),
            seen: code.seen,
            parts: sent.up_to_limit(start, SIZE_LIMIT).boxed(),
        };
        let all = reqwest::Body::wrap_stream(stream::try_unfold(pushing, Pushing::next));
        match code.ask(GitService::ReceivePack, all).await {
            Ok(answer) => Ok(Body::from_stream(answer.bytes_stream())),
            Err(error) => refused(&name, &lasting(error)?).await,
        }
    };
    let answer: Result<Body, GitCallError> = timeout(code.limit, answer)
        .await
        .map_err(GitCallError::from)?;
    Ok(answer_of("git-receive-pack-result", answer?))
}

/// A push on its way to GitHub. A pod could begin one, let its run end, and only then send the
/// rest.
struct Pushing {
    own: Own,
    seen: Instant,
    parts: BoxStream<'static, Result<Vec<u8>, PushError>>,
}

impl Pushing {
    async fn next(mut self) -> Result<Option<(Vec<u8>, Self)>, PushError> {
        // Also at the end, because GitHub may wait for it.
        let part = self.parts.try_next().await?;
        if self.seen.elapsed() > TRUST {
            self.seen = Instant::now();
            self.own.open(moments::now()?).await?;
        }
        Ok(part.map(|part| (part, self)))
    }
}

fn answer_of(kind: &str, body: impl Into<Body>) -> Response {
    let headers = [
        (CONTENT_TYPE, format!("application/x-{kind}")),
        (CACHE_CONTROL, "no-cache".to_owned()),
    ];
    (headers, body.into()).into_response()
}

/// The reason, when the same request would fail again. Any other error can go away.
fn lasting(error: GitHubError) -> Result<String, GitCallError> {
    let too_large = iter::successors(error.source(), |&cause| cause.source())
        .find_map(|cause| cause.downcast_ref::<PushError>())
        .filter(|cause| matches!(cause, PushError::TooLarge(_)));
    if let Some(cause) = too_large {
        Ok(cause.to_string())
    } else if error.is_lasting() {
        Ok(error.to_string())
    } else {
        Err(error.into())
    }
}

impl From<GitCallError> for Failure {
    fn from(error: GitCallError) -> Self {
        let code = match error {
            GitCallError::Repo(_) | GitCallError::Push(_) => ErrorCode::InvalidRequest,
            GitCallError::NotAllowed => ErrorCode::NotAllowed,
            GitCallError::Late(_) | GitCallError::GitHub(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
