use api::{
    changes::ChangeDetails,
    decisions::OpenDecisions,
    errors::{ErrorBody, ErrorCode},
    feed::IssueEvent,
    issues as wire,
    pages::{Page, PageQuery},
    products as product_wire,
};
use axum::{
    Router,
    extract::State,
    http::StatusCode,
    routing::{get, post},
};
use kernel::{
    issues::{InvalidTitle, Title},
    products::ProductName,
};
use utoipa::OpenApi;

use super::{
    Issue,
    service::{IssueError, Issues},
};
use crate::{
    goals::Words,
    http::{Failure, Json, Path, Query, UsualErrors},
    numbers::{GoalNumber, IssueNumber},
    pages::Slice,
    state::{Depends, People},
    wire::issue_state,
};

#[derive(OpenApi)]
#[openapi(paths(
    list_open_decisions,
    create_issue,
    create_issue_with_goal,
    list_issues,
    get_issue,
    get_issue_change,
    get_issue_history
))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/decisions", get(list_open_decisions))
        .route("/issues", get(list_issues).post(create_issue))
        .route("/issues/with-goal", post(create_issue_with_goal))
        .route("/issues/{number}", get(get_issue))
        .route("/issues/{number}/change", get(get_issue_change))
        .route("/issues/{number}/history", get(get_issue_history))
}

/// List the questions that wait for the caller, from old to new.
#[utoipa::path(
    get,
    path = "/decisions",
    tag = "decisions",
    responses((status = OK, body = OpenDecisions), UsualErrors),
)]
async fn list_open_decisions(
    Depends(issues): Depends<Issues>,
) -> Result<Json<OpenDecisions>, Failure> {
    Ok(Json(issues.open_decisions().await?))
}

/// Create an issue. It starts in the state `plan`, and the caller owns it.
#[utoipa::path(
    post,
    path = "/issues",
    tag = "issues",
    request_body = wire::NewIssue,
    responses(
        (status = CREATED, body = wire::Issue),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn create_issue(
    Depends(issues): Depends<Issues>,
    Json(new): Json<wire::NewIssue>,
) -> Result<(StatusCode, Json<wire::Issue>), Failure> {
    let product = ProductName::parse(&new.product.0)?;
    let title = Title::parse(&new.title)?;
    let goal = new.goal.map(GoalNumber::new);
    let issue = issues.create(&product, &title, goal).await?;
    Ok((StatusCode::CREATED, Json(issue.into())))
}

/// Save a new goal and open its first issue, which takes its title from the outcome. The caller
/// owns both. When one cannot be saved, the other is not saved either.
#[utoipa::path(
    post,
    path = "/issues/with-goal",
    tag = "issues",
    request_body = wire::NewIssueWithGoal,
    responses(
        (status = CREATED, body = wire::Issue),
        (status = FORBIDDEN, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn create_issue_with_goal(
    Depends(issues): Depends<Issues>,
    Json(new): Json<wire::NewIssueWithGoal>,
) -> Result<(StatusCode, Json<wire::Issue>), Failure> {
    let product = ProductName::parse(&new.product.0)?;
    let words = Words::parse(new.goal)?;
    let title = Title::from_prose(words.outcome())?;
    let issue = issues.create_with_goal(&product, &title, &words).await?;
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
    Depends(issues): Depends<Issues>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Page<wire::Issue>>, Failure> {
    let slice = Slice::try_from(query)?;
    let rows = issues.list(&slice).await?;
    Ok(Json(slice.page(rows, |issue| issue.number)))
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
    Depends(issues): Depends<Issues>,
    Path(number): Path<IssueNumber>,
) -> Result<Json<wire::Issue>, Failure> {
    let issue = issues.get(number).await?;
    Ok(Json(issue.into()))
}

/// Get everything that a person needs to decide on the change of an issue.
#[utoipa::path(
    get,
    path = "/issues/{number}/change",
    tag = "issues",
    params(("number" = i32, Path, minimum = 1)),
    responses(
        (status = OK, body = ChangeDetails),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_issue_change(
    State(people): State<People>,
    Depends(issues): Depends<Issues>,
    Path(number): Path<IssueNumber>,
) -> Result<Json<ChangeDetails>, Failure> {
    let change = issues.change(number, &people.conversations).await?;
    Ok(Json(change))
}

/// Get what happened to an issue, its runs and the questions about it, from new to old.
#[utoipa::path(
    get,
    path = "/issues/{number}/history",
    tag = "issues",
    params(("number" = i32, Path, minimum = 1), PageQuery),
    responses(
        (status = OK, body = Page<IssueEvent>),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_issue_history(
    Depends(issues): Depends<Issues>,
    Path(number): Path<IssueNumber>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Page<IssueEvent>>, Failure> {
    let slice = Slice::try_from(query)?;
    let happened = issues.history(number, &slice).await?;
    Ok(Json(slice.page(happened, |one| one.seq)))
}

impl From<IssueError> for Failure {
    fn from(error: IssueError) -> Self {
        let code = match error {
            IssueError::NewGoal(error) => return error.into(),
            IssueError::NotFound(_) => ErrorCode::IssueNotFound,
            IssueError::UnknownGoal(_) => ErrorCode::GoalNotFound,
            IssueError::NotAllowed(_) => ErrorCode::NotAllowed,
            IssueError::Runs(_) | IssueError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}

impl From<InvalidTitle> for Failure {
    fn from(error: InvalidTitle) -> Self {
        Self::new(ErrorCode::InvalidTitle, &error)
    }
}

impl From<Issue> for wire::Issue {
    fn from(issue: Issue) -> Self {
        Self {
            number: issue.number.get(),
            product: product_wire::ProductName(issue.product.as_str().to_owned()),
            title: issue.title.as_str().to_owned(),
            state: issue_state(issue.state),
            owner: issue.owner.as_str().to_owned(),
            goal: issue.goal.map(GoalNumber::get),
        }
    }
}
