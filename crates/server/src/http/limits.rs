use std::time::Duration;

use api::errors::ErrorCode;
use axum::{extract::Request, middleware::Next, response::Response};
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::Failure;

/// How long a request may take, with its body and the database.
pub(crate) const REQUEST_LIMIT: Duration = Duration::from_secs(10);

/// How long a body may take to arrive. It is shorter than the limit of the request, so
/// that a slow caller does not count as a failure of the server.
pub(super) const BODY_LIMIT: Duration = Duration::from_secs(5);

#[derive(Debug, Error)]
#[error("a request did not end in time")]
struct LateRequest(#[source] Elapsed);

pub(crate) async fn limit_time(request: Request, next: Next) -> Result<Response, Failure> {
    timeout(REQUEST_LIMIT, next.run(request))
        .await
        .map_err(|late| Failure::new(ErrorCode::Internal, &LateRequest(late)))
}
