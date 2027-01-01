use api::{
    decisions as wire,
    errors::{ErrorBody, ErrorCode},
};
use axum::{Router, http::StatusCode, routing::post};
use kernel::{
    approvals::Version,
    ids::DecisionId,
    reasons::{InvalidReason, Reason},
};
use utoipa::OpenApi;
use uuid::Uuid;

use super::{Choice, DecisionError, Decisions, InvalidChoice, NewAnswer};
use crate::{
    http::{Failure, Json, Path, UsualErrors},
    keys::Key as _,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(answer_decision))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new().route("/decisions/{id}/answer", post(answer_decision))
}

/// Answer a question. The answer covers only the version that it names.
#[utoipa::path(
    post,
    path = "/decisions/{id}/answer",
    tag = "decisions",
    params(("id" = Uuid, Path)),
    request_body = wire::NewAnswer,
    responses(
        (status = NO_CONTENT),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn answer_decision(
    Depends(decisions): Depends<Decisions>,
    Path(id): Path<Uuid>,
    Json(new): Json<wire::NewAnswer>,
) -> Result<StatusCode, Failure> {
    let answer = NewAnswer {
        version: Version::new(new.version),
        choice: Choice::parse(&new.option)?,
        reason: new.reason.as_deref().map(Reason::parse).transpose()?,
    };
    decisions.answer(DecisionId::from_uuid(id), &answer).await?;
    Ok(StatusCode::NO_CONTENT)
}

impl From<InvalidReason> for Failure {
    fn from(error: InvalidReason) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl From<InvalidChoice> for Failure {
    fn from(error: InvalidChoice) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl From<DecisionError> for Failure {
    fn from(error: DecisionError) -> Self {
        let code = match error {
            DecisionError::NotFound => ErrorCode::DecisionNotFound,
            DecisionError::NotAllowed(_) => ErrorCode::NotAllowed,
            DecisionError::Outdated => ErrorCode::Outdated,
            DecisionError::UnknownOption(_) | DecisionError::NeedsReason => {
                ErrorCode::InvalidRequest
            }
            DecisionError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
