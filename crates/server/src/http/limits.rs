use std::{
    collections::BTreeMap,
    sync::{Arc, Mutex, PoisonError},
    time::Duration,
};

use api::errors::ErrorCode;
use axum::{
    extract::{FromRequestParts, Request},
    http::request::Parts,
    middleware::Next,
    response::Response,
};
use kernel::ids::RunId;
use thiserror::Error;
use tokio::{
    sync::{OwnedSemaphorePermit, Semaphore, TryAcquireError},
    task::JoinError,
    time::{error::Elapsed, timeout},
};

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

/// What a route needs first, when [`limit_time`] is too short for the whole request.
pub(crate) struct InTime<T>(pub(crate) T);

impl<S: Send + Sync, T: FromRequestParts<S, Rejection = Failure>> FromRequestParts<S>
    for InTime<T>
{
    type Rejection = Failure;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Failure> {
        timeout(REQUEST_LIMIT, T::from_request_parts(parts, state))
            .await
            .map_err(|late| Failure::new(ErrorCode::Internal, &LateRequest(late)))?
            .map(Self)
    }
}

#[derive(Debug, Error)]
#[error("a request broke off")]
struct BrokenRequest(#[source] JoinError);

/// Goes on when the caller hangs up. The database does not stop a query then, so the request
/// must count as open until its connection is free again.
pub(crate) async fn finish(request: Request, next: Next) -> Result<Response, Failure> {
    tokio::spawn(next.run(request))
        .await
        .map_err(|broken| Failure::new(ErrorCode::Internal, &BrokenRequest(broken)))
}

/// `geo` sends its conversation, its code and the questions of an agent and asks for messages side
/// by side, and tries again when an answer gets lost or this is too few.
const REQUESTS_OF_A_RUN: usize = 3;

#[derive(Debug, Error)]
#[error("a run has too many open requests")]
pub(crate) struct TooManyRequests(#[from] TryAcquireError);

impl From<TooManyRequests> for Failure {
    fn from(error: TooManyRequests) -> Self {
        Self::new(ErrorCode::Internal, &error)
    }
}

/// Keeps one run from taking every connection to the database.
#[derive(Clone, Debug, Default)]
pub(crate) struct OpenRequests(Arc<Mutex<BTreeMap<RunId, Arc<Semaphore>>>>);

impl OpenRequests {
    pub(crate) fn admit(&self, run: RunId) -> Result<OwnedSemaphorePermit, TooManyRequests> {
        Ok(self.of(run).try_acquire_owned()?)
    }

    /// Waits while there are too many.
    pub(crate) async fn admit_in_turn(
        &self,
        run: RunId,
    ) -> Result<OwnedSemaphorePermit, TooManyRequests> {
        let permit = self.of(run).acquire_owned().await;
        Ok(permit.or(Err(TryAcquireError::Closed))?)
    }

    fn of(&self, run: RunId) -> Arc<Semaphore> {
        let mut runs = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        // Each permit holds its semaphore, and so does who waits for one.
        runs.retain(|_, free| Arc::strong_count(free) > 1);
        let free = runs
            .entry(run)
            .or_insert_with(|| Arc::new(Semaphore::new(REQUESTS_OF_A_RUN)));
        Arc::clone(free)
    }
}
