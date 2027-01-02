use api::{
    errors::{ErrorBody, ErrorCode},
    goals as wire,
    pages::{Page, PageQuery},
    products as product_wire,
};
use axum::{Router, http::StatusCode, routing::get};
use kernel::products::ProductName;
use utoipa::OpenApi;

use super::{GoalError, Goals, InvalidWords, Summary, Words};
use crate::{
    http::{Failure, Json, Path, Query, UsualErrors},
    numbers::GoalNumber,
    pages::Slice,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(list_goals, create_goal, get_goal))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/goals", get(list_goals).post(create_goal))
        .route("/goals/{number}", get(get_goal))
}

/// List the goals, from new to old.
#[utoipa::path(
    get,
    path = "/goals",
    tag = "goals",
    params(PageQuery),
    responses((status = OK, body = Page<wire::GoalSummary>), UsualErrors),
)]
async fn list_goals(
    Depends(goals): Depends<Goals>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Page<wire::GoalSummary>>, Failure> {
    let slice = Slice::try_from(query)?;
    let rows = goals.list(&slice).await?;
    Ok(Json(slice.page(rows, |goal| goal.number)))
}

/// Save a new goal. The caller owns it, and is asked to approve it later.
#[utoipa::path(
    post,
    path = "/goals",
    tag = "goals",
    request_body = wire::NewGoal,
    responses(
        (status = CREATED, body = wire::Goal),
        (status = FORBIDDEN, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn create_goal(
    Depends(goals): Depends<Goals>,
    Json(new): Json<wire::NewGoal>,
) -> Result<(StatusCode, Json<wire::Goal>), Failure> {
    let product = ProductName::parse(&new.product.0)?;
    let words = Words::parse(new.text)?;
    let goal = goals.create(&product, &words).await?;
    Ok((StatusCode::CREATED, Json(goals.get(goal.number).await?)))
}

/// Get one goal by its number, with its newest words.
#[utoipa::path(
    get,
    path = "/goals/{number}",
    tag = "goals",
    params(("number" = i32, Path, minimum = 1)),
    responses(
        (status = OK, body = wire::Goal),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_goal(
    Depends(goals): Depends<Goals>,
    Path(number): Path<GoalNumber>,
) -> Result<Json<wire::Goal>, Failure> {
    Ok(Json(goals.get(number).await?))
}

impl From<Summary> for wire::GoalSummary {
    fn from(goal: Summary) -> Self {
        Self {
            number: goal.number.get(),
            product: product_wire::ProductName(goal.product.as_str().to_owned()),
            owner: goal.owner.as_str().to_owned(),
            outcome: goal.text.outcome,
            horizon: goal.text.horizon,
            issues: goal.issues,
            closed: goal.closed,
        }
    }
}

impl From<GoalError> for Failure {
    fn from(error: GoalError) -> Self {
        Self::new(error.code(), &error)
    }
}

impl GoalError {
    pub(crate) const fn code(&self) -> ErrorCode {
        match self {
            Self::NotFound(_) => ErrorCode::GoalNotFound,
            Self::InvalidRevision(_) => ErrorCode::InvalidRequest,
            Self::NotAllowed(_) => ErrorCode::NotAllowed,
            Self::Database(_) => ErrorCode::Internal,
        }
    }
}

impl From<InvalidWords> for Failure {
    fn from(error: InvalidWords) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}
