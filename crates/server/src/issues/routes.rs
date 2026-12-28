use api::{
    errors::{ErrorBody, ErrorCode},
    issues as wire,
    pages::{Page, PageQuery},
    products::ProductName,
};
use axum::{Router, extract::State, http::StatusCode, routing::get};
use sqlx::PgPool;
use utoipa::OpenApi;

use super::{
    Issue,
    service::{self, IssueError},
};
use crate::{
    http::{Failure, Json, Path, Query, UsualErrors},
    pages::Slice,
    state::{People, SignedIn},
    wire::issue_state,
};

#[derive(OpenApi)]
#[openapi(paths(create_issue, list_issues, get_issue))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/issues", get(list_issues).post(create_issue))
        .route("/issues/{number}", get(get_issue))
}

/// Create an issue. It starts in the state `plan`, and the caller owns it.
#[utoipa::path(
    post,
    path = "/issues",
    tag = "issues",
    request_body = wire::NewIssue,
    responses(
        (status = CREATED, body = wire::Issue),
        UsualErrors,
    ),
)]
async fn create_issue(
    State(pool): State<PgPool>,
    SignedIn(caller): SignedIn,
    Json(new): Json<wire::NewIssue>,
) -> Result<(StatusCode, Json<wire::Issue>), Failure> {
    let issue = service::create(&pool, caller, &new.product.0, &new.title).await?;
    Ok((StatusCode::CREATED, Json(issue.into())))
}

/// List the issues, from new to old.
#[utoipa::path(
    get,
    path = "/issues",
    tag = "issues",
    params(PageQuery),
    responses((status = OK, body = Page<wire::Issue>), UsualErrors),
)]
async fn list_issues(
    State(pool): State<PgPool>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Page<wire::Issue>>, Failure> {
    let slice = Slice::try_from(query)?;
    let issues = service::list(&pool, &slice).await?;
    Ok(Json(slice.page(issues, |issue| issue.number)))
}

/// Get one issue by its number.
#[utoipa::path(
    get,
    path = "/issues/{number}",
    tag = "issues",
    params(("number" = i32, Path, minimum = 1)),
    responses(
        (status = OK, body = wire::Issue),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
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
        let code = match error {
            IssueError::NotFound(_) => ErrorCode::IssueNotFound,
            IssueError::InvalidTitle(_) => ErrorCode::InvalidTitle,
            IssueError::InvalidProduct(_) => ErrorCode::InvalidProduct,
            IssueError::NoOwner => ErrorCode::NotAllowed,
            IssueError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}

impl From<Issue> for wire::Issue {
    fn from(issue: Issue) -> Self {
        Self {
            number: issue.number,
            product: ProductName(issue.product),
            title: issue.title,
            state: issue_state(issue.state),
            owner: issue.owner,
            goal: issue.goal,
        }
    }
}
