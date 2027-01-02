use api::{
    atif::AtifPage,
    errors::{ErrorBody, ErrorCode},
    pages::PageQuery,
    runs::ConversationPage,
};
use axum::{Router, extract::State, routing::get};
use kernel::ids::RunId;
use utoipa::OpenApi;
use uuid::Uuid;

use super::{ConversationError, log_behind};
use crate::{
    conversations::ReadError,
    http::{Failure, Json, Path, Query, UsualErrors},
    keys::Key as _,
    pages::Slice,
    runs::Runs,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(get_run_conversation, get_run_atif))]
pub(crate) struct PeopleContract;

pub(crate) fn people_routes() -> Router<People> {
    Router::new()
        .route("/runs/{id}/conversation", get(get_run_conversation))
        .route("/runs/{id}/atif", get(get_run_atif))
}

/// Get what an agent was told, what it said, and each tool that it used with the result, as its
/// harness saved it.
#[utoipa::path(
    get,
    path = "/runs/{id}/conversation",
    tag = "runs",
    params(("id" = Uuid, Path), PageQuery),
    responses(
        (status = OK, body = ConversationPage),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_run_conversation(
    State(people): State<People>,
    Depends(runs): Depends<Runs>,
    Path(id): Path<Uuid>,
    Query(query): Query<PageQuery>,
) -> Result<Json<ConversationPage>, Failure> {
    let slice = Slice::try_from(query)?;
    let run = RunId::from_uuid(id);
    let pieces = runs
        .conversation(run, &people.conversations, &slice)
        .await?;
    Ok(Json(pieces.into()))
}

/// Get the same conversation in ATIF v2.0, whatever the harness.
#[utoipa::path(
    get,
    path = "/runs/{id}/atif",
    tag = "runs",
    params(("id" = Uuid, Path), PageQuery),
    responses(
        (status = OK, body = AtifPage),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_run_atif(
    State(people): State<People>,
    Depends(runs): Depends<Runs>,
    Path(id): Path<Uuid>,
    Query(query): Query<PageQuery>,
) -> Result<Json<AtifPage>, Failure> {
    let slice = Slice::try_from(query)?;
    let run = RunId::from_uuid(id);
    let records = runs.atif(run, &people.conversations, &slice).await?;
    if let Some(error) = &records.behind {
        log_behind(run, error);
    }
    Ok(Json(records.into()))
}

impl From<ConversationError> for Failure {
    fn from(error: ConversationError) -> Self {
        let code = match &error {
            ConversationError::NoRun => ErrorCode::RunNotFound,
            ConversationError::NotAllowed(_) => ErrorCode::NotAllowed,
            ConversationError::Hidden => ErrorCode::NotReady,
            ConversationError::Unread(ReadError::Missing) => ErrorCode::ConversationNotFound,
            ConversationError::Unread(ReadError::Cursor) => ErrorCode::InvalidRequest,
            ConversationError::UnknownHarness
            | ConversationError::Unread(ReadError::Failed(_))
            | ConversationError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
