use api::{
    errors::{ErrorBody, ErrorCode},
    issues as wire,
};
use axum::{
    Router,
    extract::State,
    http::StatusCode,
    routing::{get, post},
};
use kernel::issues::IssueState;
use sqlx::PgPool;
use utoipa::OpenApi;

use super::{
    service::{self, IssueError},
    store::Issue,
};
use crate::http::{Failure, Json, Path};

#[derive(OpenApi)]
#[openapi(paths(create_issue, get_issue))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<PgPool> {
    Router::new()
        .route("/issues", post(create_issue))
        .route("/issues/{number}", get(get_issue))
}

/// Create an issue. It starts in the state `plan`.
#[utoipa::path(
    post,
    path = "/issues",
    tag = "issues",
    request_body = wire::NewIssue,
    responses(
        (status = CREATED, body = wire::Issue),
        (status = BAD_REQUEST, body = ErrorBody),
        (status = INTERNAL_SERVER_ERROR, body = ErrorBody),
    ),
)]
async fn create_issue(
    State(pool): State<PgPool>,
    Json(new): Json<wire::NewIssue>,
) -> Result<(StatusCode, Json<wire::Issue>), Failure> {
    let issue = service::create(&pool, &new.title).await?;
    Ok((StatusCode::CREATED, Json(issue.into())))
}

/// Get one issue by its number.
#[utoipa::path(
    get,
    path = "/issues/{number}",
    tag = "issues",
    params(("number" = i32, Path, minimum = 1)),
    responses(
        (status = OK, body = wire::Issue),
        (status = BAD_REQUEST, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = INTERNAL_SERVER_ERROR, body = ErrorBody),
    ),
)]
async fn get_issue(
    State(pool): State<PgPool>,
    Path(number): Path<i32>,
) -> Result<Json<wire::Issue>, Failure> {
    let issue = service::get(&pool, number).await?;
    Ok(Json(issue.into()))
}

impl From<IssueError> for Failure {
    fn from(error: IssueError) -> Self {
        match error {
            IssueError::NotFound(_) => {
                Self::new(StatusCode::NOT_FOUND, ErrorCode::IssueNotFound, &error)
            }
            IssueError::InvalidTitle(_) => {
                Self::new(StatusCode::BAD_REQUEST, ErrorCode::InvalidTitle, &error)
            }
            IssueError::Database(_) => Self::internal(&error),
        }
    }
}

impl From<Issue> for wire::Issue {
    fn from(issue: Issue) -> Self {
        Self {
            number: issue.number,
            title: issue.title,
            state: to_wire(issue.state),
        }
    }
}

fn to_wire(state: IssueState) -> wire::IssueState {
    match state {
        IssueState::Plan => wire::IssueState::Plan,
        IssueState::Build => wire::IssueState::Build,
        IssueState::Prove => wire::IssueState::Prove,
        IssueState::Ship => wire::IssueState::Ship,
        IssueState::Closed => wire::IssueState::Closed,
    }
}
