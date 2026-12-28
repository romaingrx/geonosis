use std::{error::Error, time::Duration};

use api::errors::{ErrorBody, ErrorCode};
use axum::{
    extract::{
        self, FromRequest, FromRequestParts, Request,
        rejection::{JsonRejection, PathRejection, QueryRejection},
    },
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
};
use kernel::products::InvalidProductName;
use serde::{Serialize, de::DeserializeOwned};
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};
use utoipa::IntoResponses;

/// How long a request may take, with its body and the database.
pub(crate) const REQUEST_LIMIT: Duration = Duration::from_secs(10);

/// How long a body may take to arrive. It is shorter than the limit of the request, so
/// that a slow caller does not count as a failure of the server.
const BODY_LIMIT: Duration = Duration::from_secs(5);

#[derive(Debug, Error)]
enum TooLate {
    #[error("the body did not arrive in time")]
    Body(#[source] Elapsed),
    #[error("a request did not end in time")]
    Request(#[source] Elapsed),
}

/// Like the one of axum, but a wrong or late body gives an [`ErrorBody`].
pub(crate) struct Json<T>(pub(crate) T);

impl<S: Send + Sync, T: DeserializeOwned> FromRequest<S> for Json<T> {
    type Rejection = Failure;

    async fn from_request(request: Request, state: &S) -> Result<Self, Failure> {
        let axum::Json(body) = timeout(BODY_LIMIT, axum::Json::from_request(request, state))
            .await
            .map_err(|late| Failure::new(ErrorCode::InvalidRequest, &TooLate::Body(late)))??;
        Ok(Self(body))
    }
}

impl<T: Serialize> IntoResponse for Json<T> {
    fn into_response(self) -> Response {
        axum::Json(self.0).into_response()
    }
}

/// Like the one of axum, but a wrong path gives an [`ErrorBody`].
#[derive(FromRequestParts)]
#[from_request(via(extract::Path), rejection(Failure))]
pub(crate) struct Path<T>(pub(crate) T);

/// Like the one of axum, but a wrong query gives an [`ErrorBody`].
#[derive(FromRequestParts)]
#[from_request(via(extract::Query), rejection(Failure))]
pub(crate) struct Query<T>(pub(crate) T);

/// The errors that every endpoint can return, for the contract.
#[derive(IntoResponses)]
#[expect(dead_code, reason = "only the contract reads it")]
pub(crate) enum UsualErrors {
    /// The request does not match the contract.
    #[response(status = BAD_REQUEST)]
    BadRequest(ErrorBody),
    /// The server failed.
    #[response(status = INTERNAL_SERVER_ERROR)]
    Internal(ErrorBody),
}

/// An error on its way to the caller.
pub(crate) struct Failure(ErrorBody);

impl Failure {
    /// The caller gets the text of the error, except when the server failed. Then
    /// only the operator does.
    #[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
    pub(crate) fn new(code: ErrorCode, error: &dyn Error) -> Self {
        let message = if code == ErrorCode::Internal {
            eprintln!("{error}");
            "the server failed".to_owned()
        } else {
            error.to_string()
        };
        Self(ErrorBody { code, message })
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        let status = match self.0.code {
            ErrorCode::InvalidRequest | ErrorCode::InvalidTitle | ErrorCode::InvalidProduct => {
                StatusCode::BAD_REQUEST
            }
            ErrorCode::NotAllowed => StatusCode::FORBIDDEN,
            ErrorCode::UnknownPath
            | ErrorCode::IssueNotFound
            | ErrorCode::GoalNotFound
            | ErrorCode::DecisionNotFound
            | ErrorCode::RunNotFound => StatusCode::NOT_FOUND,
            ErrorCode::Outdated
            | ErrorCode::AlreadyClaimed
            | ErrorCode::OnHold
            | ErrorCode::NotReady
            | ErrorCode::RunEnded => StatusCode::CONFLICT,
            ErrorCode::MethodNotAllowed => StatusCode::METHOD_NOT_ALLOWED,
            ErrorCode::Internal => StatusCode::INTERNAL_SERVER_ERROR,
        };
        (status, axum::Json(self.0)).into_response()
    }
}

impl From<JsonRejection> for Failure {
    fn from(rejection: JsonRejection) -> Self {
        Self::new(ErrorCode::InvalidRequest, &rejection)
    }
}

impl From<PathRejection> for Failure {
    fn from(rejection: PathRejection) -> Self {
        // axum also rejects when the route itself is written wrong.
        let code = if rejection.status().is_server_error() {
            ErrorCode::Internal
        } else {
            ErrorCode::InvalidRequest
        };
        Self::new(code, &rejection)
    }
}

impl From<QueryRejection> for Failure {
    fn from(rejection: QueryRejection) -> Self {
        Self::new(ErrorCode::InvalidRequest, &rejection)
    }
}

pub(crate) async fn limit_time(request: Request, next: Next) -> Result<Response, Failure> {
    timeout(REQUEST_LIMIT, next.run(request))
        .await
        .map_err(|late| Failure::new(ErrorCode::Internal, &TooLate::Request(late)))
}

impl From<InvalidProductName> for Failure {
    fn from(error: InvalidProductName) -> Self {
        Self::new(ErrorCode::InvalidProduct, &error)
    }
}

pub(crate) async fn unknown_path() -> Failure {
    Failure(ErrorBody {
        code: ErrorCode::UnknownPath,
        message: "the API has nothing at this path".to_owned(),
    })
}

pub(crate) async fn method_not_allowed() -> Failure {
    Failure(ErrorBody {
        code: ErrorCode::MethodNotAllowed,
        message: "this path does not support the method".to_owned(),
    })
}
