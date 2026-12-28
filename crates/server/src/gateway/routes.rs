use api::errors::{ErrorBody, ErrorCode};
use axum::{
    Router,
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::post,
};
use kernel::ids::RunId;
use sqlx::PgPool;
use thiserror::Error;
use utoipa::OpenApi;
use uuid::Uuid;

use super::store;
use crate::{
    http::{Failure, UsualErrors},
    keys::Key as _,
};

/// The gateway fills it in from the token, so a pod cannot choose it there.
const RUN: &str = "geonosis-run";

#[derive(OpenApi)]
#[openapi(paths(allow_model_call))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<PgPool> {
    Router::new().route("/gateway/run", post(allow_model_call))
}

#[derive(Debug, Error)]
enum Refused {
    #[error("the header geonosis-run holds no id of a run")]
    NoRun,
    // A pod reads this answer, so it does not say which runs exist.
    #[error("this run cannot call a model now")]
    NotAtWork,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// Say whether a run may call a model now. The gateway asks before each call.
#[utoipa::path(
    post,
    path = "/gateway/run",
    tag = "gateway",
    params(("geonosis-run" = Uuid, Header, description = "The run in the token")),
    responses(
        (status = NO_CONTENT, description = "It may"),
        (status = FORBIDDEN, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn allow_model_call(
    State(pool): State<PgPool>,
    headers: HeaderMap,
) -> Result<StatusCode, Failure> {
    let run = run(&headers).ok_or(Refused::NoRun)?;
    if store::is_at_work(&pool, run).await.map_err(Refused::from)? {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(Refused::NotAtWork.into())
    }
}

fn run(headers: &HeaderMap) -> Option<RunId> {
    let id = headers.get(RUN)?.to_str().ok()?;
    Uuid::try_parse(id).ok().map(RunId::from_uuid)
}

impl From<Refused> for Failure {
    fn from(error: Refused) -> Self {
        let code = match error {
            Refused::NoRun => ErrorCode::InvalidRequest,
            Refused::NotAtWork => ErrorCode::NotAllowed,
            Refused::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
