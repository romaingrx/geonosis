use api::{
    errors::{ErrorBody, ErrorCode},
    runs::{Assignment, HandIn},
};
use axum::{
    Router,
    extract::FromRequestParts,
    http::{StatusCode, request::Parts},
    middleware,
    routing::{get, post},
};
use kernel::{ids::RunId, runs::NotAccepted};
use thiserror::Error;
use tokio::sync::OwnedSemaphorePermit;
use utoipa::OpenApi;

use super::{HandInError, HandedIn, InvalidHandIn, Runs, assignment::AssignmentError};
use crate::{
    http::{self, Failure, Json, UsualErrors},
    issues::InvalidPlan,
    moments,
    products::Product,
    state::{Depends, Pods},
};

#[derive(OpenApi)]
#[openapi(paths(get_assignment, hand_in))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<Pods> {
    Router::new()
        .route("/run", get(get_assignment))
        .route("/run/result", post(hand_in))
        .layer(middleware::from_fn(http::finish))
}

/// The run of the pod that asks. No path names a run, so a pod cannot ask for another one.
struct Own {
    run: RunId,
    product: Product,
    runs: Runs,
    _open: OwnedSemaphorePermit,
}

#[derive(Debug, Error)]
#[error("core has no settings for the product of this run")]
struct UnknownProduct;

impl FromRequestParts<Pods> for Own {
    type Rejection = Failure;

    async fn from_request_parts(parts: &mut Parts, state: &Pods) -> Result<Self, Failure> {
        let Depends(runs) = Depends::<Runs>::from_request_parts(parts, state).await?;
        let run = runs.asking()?;
        let open = state.open_requests.admit(run)?;
        let name = runs.product(run).await?;
        let product = state.products.find(&name).cloned();
        Ok(Self {
            run,
            product: product.ok_or_else(|| Failure::new(ErrorCode::Internal, &UnknownProduct))?,
            runs,
            _open: open,
        })
    }
}

/// Get the work of the run that asks. Asking again is fine.
#[utoipa::path(
    get,
    path = "/run",
    tag = "runs",
    responses(
        (status = OK, body = Assignment),
        (status = UNAUTHORIZED, body = ErrorBody),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_assignment(own: Own) -> Result<Json<Assignment>, Failure> {
    let now = moments::now()?;
    let assignment = own.runs.assignment(&own.product, own.run, now).await?;
    Ok(Json(assignment))
}

/// Hand in the result of the run that asks, which ends it. The same result can come twice.
#[utoipa::path(
    post,
    path = "/run/result",
    tag = "runs",
    request_body = HandIn,
    responses(
        (status = NO_CONTENT, description = "It is saved"),
        (status = UNAUTHORIZED, body = ErrorBody),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn hand_in(own: Own, Json(handed_in): Json<HandIn>) -> Result<StatusCode, Failure> {
    let handed_in = HandedIn::parse(handed_in)?;
    let now = moments::now()?;
    own.runs
        .hand_in(&own.product, own.run, &handed_in, now)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

impl From<InvalidHandIn> for Failure {
    fn from(error: InvalidHandIn) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl HandInError {
    const fn code(&self) -> ErrorCode {
        match self {
            Self::NotFound => ErrorCode::RunNotFound,
            Self::NotAllowed(_) | Self::NotAccepted(NotAccepted::NotYours) => ErrorCode::NotAllowed,
            Self::NotAccepted(NotAccepted::Ended) => ErrorCode::RunEnded,
            Self::NotAccepted(NotAccepted::WrongResult)
            | Self::InvalidResult(_)
            | Self::InvalidPlan(
                InvalidPlan::UnknownGoal(_)
                | InvalidPlan::OtherGoal
                | InvalidPlan::UnknownCriterion(_)
                | InvalidPlan::UnknownPromise(_)
                | InvalidPlan::UnknownRepo(_)
                | InvalidPlan::Repeated(_)
                | InvalidPlan::Map(_)
                | InvalidPlan::UnknownIssue(_)
                | InvalidPlan::Circular,
            ) => ErrorCode::InvalidRequest,
            // `geo` tries again only when core failed.
            Self::UnknownImage
            | Self::InvalidPlan(InvalidPlan::Database(_))
            | Self::Database(_) => ErrorCode::Internal,
        }
    }
}

impl From<HandInError> for Failure {
    fn from(error: HandInError) -> Self {
        Self::new(error.code(), &error)
    }
}

impl From<AssignmentError> for Failure {
    fn from(error: AssignmentError) -> Self {
        let code = match &error {
            AssignmentError::NotAtWork(error) => error.code(),
            AssignmentError::NoWork => ErrorCode::NotAllowed,
            AssignmentError::Unapproved => ErrorCode::NotReady,
            AssignmentError::Map(_) | AssignmentError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
