use api::errors::{ErrorBody, ErrorCode};
use axum::{
    Router,
    extract::State,
    http::{HeaderName, HeaderValue, StatusCode, header::InvalidHeaderValue},
    routing::post,
};
use thiserror::Error;
use utoipa::OpenApi;

use super::store;
use crate::{
    http::{Bearer, Failure, UsualErrors},
    keys::Key as _,
    reconciler::OutsideError,
    state::Pods,
    tokens::Audience,
};

// The gateway reads headers, because it would hold back a streamed answer of the model to
// read a body.
const RUN: HeaderName = HeaderName::from_static("geonosis-run");
const PROVIDER: HeaderName = HeaderName::from_static("geonosis-provider");
const MODEL: HeaderName = HeaderName::from_static("geonosis-model");

#[derive(OpenApi)]
#[openapi(paths(allow_model_call))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<Pods> {
    Router::new().route("/gateway/run", post(allow_model_call))
}

#[derive(Debug, Error)]
enum Refused {
    #[error("this token belongs to no pod of a run")]
    UnknownToken,
    #[error("this run cannot call a model now")]
    NotAtWork,
    #[error(transparent)]
    Outside(#[from] OutsideError),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
    #[error("a header cannot hold the name of this model or provider")]
    Name(#[from] InvalidHeaderValue),
}

/// Say which model a run may call now. The gateway asks before each call, with the token that
/// the pod sent.
#[utoipa::path(
    post,
    path = "/gateway/run",
    tag = "gateway",
    responses(
        (status = NO_CONTENT, description = "It may call this model", headers(
            ("geonosis-run" = Uuid),
            ("geonosis-provider"),
            ("geonosis-model"),
        )),
        (status = UNAUTHORIZED, body = ErrorBody),
        (status = FORBIDDEN, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn allow_model_call(
    State(pods): State<Pods>,
    Bearer(token): Bearer,
) -> Result<(StatusCode, [(HeaderName, HeaderValue); 3]), Failure> {
    let run = pods
        .tokens
        .run(&token, Audience::Gateway)
        .await
        .map_err(Refused::from)?
        .ok_or(Refused::UnknownToken)?;
    let model = store::model(&pods.pool, run)
        .await
        .map_err(Refused::from)?
        .ok_or(Refused::NotAtWork)?;
    let value = |text: &str| HeaderValue::from_str(text).map_err(Refused::from);
    let headers = [
        (RUN, value(&run.uuid().to_string())?),
        (PROVIDER, value(&model.provider)?),
        (MODEL, value(&model.name)?),
    ];
    Ok((StatusCode::NO_CONTENT, headers))
}

impl From<Refused> for Failure {
    fn from(error: Refused) -> Self {
        let code = match error {
            Refused::UnknownToken => ErrorCode::UnknownToken,
            Refused::NotAtWork => ErrorCode::NotAllowed,
            Refused::Outside(_) | Refused::Database(_) | Refused::Name(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
