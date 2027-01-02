use std::{error::Error, fmt::Display, time::SystemTimeError};

use api::errors::{ErrorBody, ErrorCode};
use axum::{
    extract::rejection::{JsonRejection, PathRejection, QueryRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use kernel::products::InvalidProductName;
use utoipa::IntoResponses;

/// The errors that every endpoint can return, for the contract.
#[derive(IntoResponses)]
#[expect(dead_code, reason = "only the contract reads it")]
pub(crate) enum UsualErrors {
    /// The request does not match the contract.
    #[response(status = BAD_REQUEST)]
    BadRequest(ErrorBody),
    /// Nobody is signed in, or the token belongs to no run.
    #[response(status = UNAUTHORIZED)]
    Unauthorized(ErrorBody),
    /// The server failed.
    #[response(status = INTERNAL_SERVER_ERROR)]
    Internal(ErrorBody),
}

#[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
pub(crate) fn report(error: &(impl Display + ?Sized)) {
    eprintln!("{error}");
}

/// An error on its way to the caller.
pub(crate) struct Failure(ErrorBody);

impl Failure {
    /// The caller gets the text of the error, except when the server or the code host
    /// failed. Then only the operator does.
    pub(crate) fn new(code: ErrorCode, error: &dyn Error) -> Self {
        let hidden = if code == ErrorCode::Internal {
            "the server failed"
        } else if code == ErrorCode::CodeHostFailed {
            "the code host did not answer"
        } else {
            let message = error.to_string();
            return Self(ErrorBody { code, message });
        };
        report(error);
        let message = hidden.to_owned();
        Self(ErrorBody { code, message })
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        let status = match self.0.code {
            ErrorCode::InvalidRequest | ErrorCode::InvalidTitle | ErrorCode::InvalidProduct => {
                StatusCode::BAD_REQUEST
            }
            ErrorCode::UnknownToken | ErrorCode::NotSignedIn => StatusCode::UNAUTHORIZED,
            ErrorCode::NotAllowed => StatusCode::FORBIDDEN,
            ErrorCode::UnknownPath
            | ErrorCode::IssueNotFound
            | ErrorCode::GoalNotFound
            | ErrorCode::DecisionNotFound
            | ErrorCode::CommentNotFound
            | ErrorCode::DocumentNotFound
            | ErrorCode::MessageNotFound
            | ErrorCode::RunNotFound
            | ErrorCode::MapNotFound
            | ErrorCode::CodeNotFound
            | ErrorCode::ConversationNotFound => StatusCode::NOT_FOUND,
            ErrorCode::Outdated
            | ErrorCode::AlreadyClaimed
            | ErrorCode::OnHold
            | ErrorCode::NotReady
            | ErrorCode::RunEnded
            | ErrorCode::ConversationFull => StatusCode::CONFLICT,
            ErrorCode::MethodNotAllowed => StatusCode::METHOD_NOT_ALLOWED,
            ErrorCode::CodeHostFailed => StatusCode::BAD_GATEWAY,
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

impl From<InvalidProductName> for Failure {
    fn from(error: InvalidProductName) -> Self {
        Self::new(ErrorCode::InvalidProduct, &error)
    }
}

impl From<sqlx::Error> for Failure {
    fn from(error: sqlx::Error) -> Self {
        Self::new(ErrorCode::Internal, &error)
    }
}

impl From<SystemTimeError> for Failure {
    fn from(error: SystemTimeError) -> Self {
        Self::new(ErrorCode::Internal, &error)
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
