use std::error::Error;

use api::errors::{ErrorBody, ErrorCode};
use axum::{
    extract::{
        self, FromRequest, FromRequestParts,
        rejection::{JsonRejection, PathRejection},
    },
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;

/// Like the one of axum, but a wrong body gives an [`ErrorBody`].
#[derive(FromRequest)]
#[from_request(via(axum::Json), rejection(Failure))]
pub(crate) struct Json<T>(pub(crate) T);

impl<T: Serialize> IntoResponse for Json<T> {
    fn into_response(self) -> Response {
        axum::Json(self.0).into_response()
    }
}

/// Like the one of axum, but a wrong path gives an [`ErrorBody`].
#[derive(FromRequestParts)]
#[from_request(via(extract::Path), rejection(Failure))]
pub(crate) struct Path<T>(pub(crate) T);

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
            ErrorCode::InvalidRequest | ErrorCode::InvalidTitle => StatusCode::BAD_REQUEST,
            ErrorCode::UnknownPath | ErrorCode::IssueNotFound => StatusCode::NOT_FOUND,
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
