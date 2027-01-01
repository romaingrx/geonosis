use api::{
    errors::{ErrorBody, ErrorCode},
    goals as wire, products as product_wire,
};
use axum::{
    Router,
    http::StatusCode,
    routing::{get, post},
};
use kernel::products::ProductName;
use utoipa::OpenApi;

use super::{Goal, GoalError, Goals, InvalidWords, Words};
use crate::{
    http::{Failure, Json, Path, UsualErrors},
    numbers::GoalNumber,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(create_goal, get_goal))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/goals", post(create_goal))
        .route("/goals/{number}", get(get_goal))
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
    let goal = goal.try_into().map_err(GoalError::from)?;
    Ok((StatusCode::CREATED, Json(goal)))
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
    let goal = goals.get(number).await?;
    Ok(Json(goal.try_into().map_err(GoalError::from)?))
}

impl From<GoalError> for Failure {
    fn from(error: GoalError) -> Self {
        let code = match error {
            GoalError::NotFound(_) => ErrorCode::GoalNotFound,
            GoalError::InvalidRevision(_) => ErrorCode::InvalidRequest,
            GoalError::NotAllowed(_) => ErrorCode::NotAllowed,
            GoalError::Outdated => ErrorCode::Outdated,
            GoalError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}

impl From<InvalidWords> for Failure {
    fn from(error: InvalidWords) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl TryFrom<Goal> for wire::Goal {
    type Error = sqlx::Error;

    fn try_from(goal: Goal) -> sqlx::Result<Self> {
        Ok(Self {
            version: goal.version()?.as_str().to_owned(),
            number: goal.number.get(),
            product: product_wire::ProductName(goal.product.as_str().to_owned()),
            owner: goal.owner_login.as_str().to_owned(),
            edit: goal.edit.get(),
            text: goal.text,
        })
    }
}
