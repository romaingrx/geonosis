use api::{
    code::LiveCodePage,
    errors::{ErrorBody, ErrorCode},
    pages::PageQuery,
};
use axum::{Router, extract::State, routing::get};
use kernel::ids::RunId;
use utoipa::OpenApi;
use uuid::Uuid;

use super::CodeError;
use crate::{
    http::{Failure, Json, Path, Query, UsualErrors},
    journal::ReadError,
    keys::Key as _,
    pages::Slice,
    runs::Runs,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(get_run_code))]
pub(crate) struct PeopleContract;

pub(crate) fn people_routes() -> Router<People> {
    Router::new().route("/runs/{id}/code", get(get_run_code))
}

/// Get what the agent of a build changed since it started, also while it works.
#[utoipa::path(
    get,
    path = "/runs/{id}/code",
    tag = "runs",
    params(("id" = Uuid, Path), PageQuery),
    responses(
        (status = OK, body = LiveCodePage),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_run_code(
    State(people): State<People>,
    Depends(runs): Depends<Runs>,
    Path(id): Path<Uuid>,
    Query(query): Query<PageQuery>,
) -> Result<Json<LiveCodePage>, Failure> {
    let slice = Slice::try_from(query)?;
    let journal = people.conversations.code();
    let run = RunId::from_uuid(id);
    Ok(Json(runs.code(run, &journal, &slice).await?))
}

impl From<CodeError> for Failure {
    fn from(error: CodeError) -> Self {
        let code = match error {
            CodeError::Run(error) => return error.into(),
            CodeError::NoBuild => ErrorCode::CodeNotFound,
            CodeError::Unread(ReadError::Missing | ReadError::Cursor) => ErrorCode::InvalidRequest,
            CodeError::Unread(ReadError::Failed(_))
            | CodeError::Broken(_)
            | CodeError::Failed(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
