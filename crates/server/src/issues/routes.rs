use api::{
    changes::ChangeDetails,
    code::{ChangedCode, CodeQuery},
    decisions::OpenDecisions,
    errors::{ErrorBody, ErrorCode},
    feed::IssueEvent,
    issues as wire,
    origins::{LineOrigins, OriginsQuery},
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
    ids::DecisionId,
    issues::{InvalidTitle, Title},
    products::ProductName,
};
use utoipa::OpenApi;

use super::{
    Issue,
    code::CodeError,
    service::{IssueError, Issues},
    setup::MoveSetupError,
};
use crate::{
    github::GitHubError,
    goals::Words,
    http::{Failure, Json, Path, Query, UsualErrors},
    keys::Key as _,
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
    get_issue_code,
    get_issue_code_origins,
    get_issue_history,
    move_issue_setup
))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/decisions", get(list_open_decisions))
        .route("/issues", get(list_issues).post(create_issue))
        .route("/issues/with-goal", post(create_issue_with_goal))
        .route("/issues/{number}", get(get_issue))
        .route("/issues/{number}/change", get(get_issue_change))
        .route("/issues/{number}/code", get(get_issue_code))
        .route("/issues/{number}/code/origins", get(get_issue_code_origins))
        .route("/issues/{number}/history", get(get_issue_history))
        .route("/issues/{number}/setup", post(move_issue_setup))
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
    params(PageQuery, wire::IssueFilter),
    responses((status = OK, body = Page<wire::Issue>), UsualErrors),
)]
async fn list_issues(
    Depends(issues): Depends<Issues>,
    Query(query): Query<PageQuery>,
    Query(wire::IssueFilter { goal }): Query<wire::IssueFilter>,
) -> Result<Json<Page<wire::Issue>>, Failure> {
    let slice = Slice::try_from(query)?;
    let rows = issues.list(goal.map(GoalNumber::new), &slice).await?;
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

/// Let the next runs of an issue use the agents of the newest setup of its product. Only the
/// owner of the issue may.
#[utoipa::path(
    post,
    path = "/issues/{number}/setup",
    tag = "issues",
    params(("number" = i32, Path, minimum = 1)),
    responses(
        (status = OK, body = wire::IssueSetup),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn move_issue_setup(
    Depends(issues): Depends<Issues>,
    Path(number): Path<IssueNumber>,
) -> Result<Json<wire::IssueSetup>, Failure> {
    Ok(Json(issues.move_setup(number).await?))
}

/// Get the code that a question about the merge of an issue covers.
#[utoipa::path(
    get,
    path = "/issues/{number}/code",
    tag = "issues",
    params(("number" = i32, Path, minimum = 1), CodeQuery),
    responses(
        (status = OK, body = ChangedCode),
        (status = NOT_FOUND, body = ErrorBody),
        (status = BAD_GATEWAY, body = ErrorBody, description = "The code host did not answer"),
        UsualErrors,
    ),
)]
async fn get_issue_code(
    Depends(issues): Depends<Issues>,
    State(people): State<People>,
    Path(number): Path<IssueNumber>,
    Query(CodeQuery { decision }): Query<CodeQuery>,
) -> Result<Json<ChangedCode>, Failure> {
    let decision = DecisionId::from_uuid(decision);
    let code = issues.code(number, decision, &people.github).await?;
    Ok(Json(code))
}

/// Get why the older lines of a file are there, for a file that the change of an issue touches.
#[utoipa::path(
    get,
    path = "/issues/{number}/code/origins",
    tag = "issues",
    params(("number" = i32, Path, minimum = 1), OriginsQuery),
    responses(
        (status = OK, body = LineOrigins),
        (status = NOT_FOUND, body = ErrorBody),
        (status = BAD_GATEWAY, body = ErrorBody, description = "The code host did not answer"),
        UsualErrors,
    ),
)]
async fn get_issue_code_origins(
    Depends(issues): Depends<Issues>,
    State(people): State<People>,
    Path(number): Path<IssueNumber>,
    Query(OriginsQuery {
        decision,
        part,
        path,
    }): Query<OriginsQuery>,
) -> Result<Json<LineOrigins>, Failure> {
    let decision = DecisionId::from_uuid(decision);
    let github = &people.github;
    let origins = issues
        .origins(number, decision, part, &path, github)
        .await?;
    Ok(Json(origins))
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
        Self::new(error.code(), &error)
    }
}

impl IssueError {
    const fn code(&self) -> ErrorCode {
        match self {
            Self::NewGoal(error) => error.code(),
            Self::NotFound(_) => ErrorCode::IssueNotFound,
            Self::UnknownGoal(_) => ErrorCode::GoalNotFound,
            Self::NotAllowed(_) => ErrorCode::NotAllowed,
            Self::Runs(_) | Self::Database(_) => ErrorCode::Internal,
        }
    }
}

impl From<CodeError> for Failure {
    fn from(error: CodeError) -> Self {
        let code = match &error {
            CodeError::Issue(issue) => issue.code(),
            CodeError::NoMerge => ErrorCode::DecisionNotFound,
            CodeError::NoFile | CodeError::GitHub(GitHubError::NotConnected(_)) => {
                ErrorCode::CodeNotFound
            }
            CodeError::GitHub(cause) if cause.is_lasting() => ErrorCode::CodeNotFound,
            CodeError::GitHub(_) | CodeError::Late(_) => ErrorCode::CodeHostFailed,
        };
        Self::new(code, &error)
    }
}

impl From<MoveSetupError> for Failure {
    fn from(error: MoveSetupError) -> Self {
        let code = match error {
            MoveSetupError::NotFound(_) => ErrorCode::IssueNotFound,
            MoveSetupError::NotAllowed(_) => ErrorCode::NotAllowed,
            MoveSetupError::NotStarted | MoveSetupError::OtherProof | MoveSetupError::Closed => {
                ErrorCode::NotReady
            }
            MoveSetupError::Database(_) => ErrorCode::Internal,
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
