use std::{pin::pin, time::Duration};

use api::{
    errors::{ErrorBody, ErrorCode},
    messages as wire,
};
use axum::{
    Router,
    extract::State,
    http::StatusCode,
    middleware,
    routing::{get, post},
};
use futures_util::StreamExt as _;
use kernel::{
    ids::{MessageId, RunId},
    messages::{InvalidWords, Words},
    runs::NotSteered,
};
use serde::Deserialize;
use tokio::time::sleep;
use utoipa::OpenApi;
use uuid::Uuid;

use super::{MessageError, Messages, Unread, service::Written};
use crate::{
    http::{self, Failure, InTime, Json, Path, Query, UsualErrors},
    keys::Key as _,
    moments,
    runs::{Own, OwnInTurn, steering},
    state::{Depends, People, Pods},
};

/// `geo` gives up later than this.
const LONGEST_WAIT: Duration = Duration::from_secs(25);

#[derive(OpenApi)]
#[openapi(paths(write_message, get_run_messages))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new().route(
        "/runs/{id}/messages",
        get(get_run_messages).post(write_message),
    )
}

#[derive(OpenApi)]
#[openapi(paths(get_unread_messages, confirm_message))]
pub(crate) struct PodContract;

pub(crate) fn pod_routes() -> Router<Pods> {
    Router::new()
        .route("/run/messages/{id}/read", post(confirm_message))
        .layer(middleware::from_fn(http::finish))
}

/// Of the same contract, without the limit for the time of a request.
pub(crate) fn waiting_routes() -> Router<Pods> {
    Router::new().route("/run/messages", get(get_unread_messages))
}

/// Write to the agent of a run while it works. It reads the message at its next step.
#[utoipa::path(
    post,
    path = "/runs/{id}/messages",
    tag = "runs",
    params(("id" = Uuid, Path)),
    request_body = wire::NewMessage,
    responses(
        (status = CREATED, body = wire::Message),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn write_message(
    Depends(messages): Depends<Messages>,
    Path(id): Path<Uuid>,
    Json(new): Json<wire::NewMessage>,
) -> Result<(StatusCode, Json<wire::Message>), Failure> {
    let words = Words::parse(&new.text)?;
    let message = MessageId::from_uuid(new.id);
    let run = RunId::from_uuid(id);
    let saved = messages
        .write(run, message, &words, moments::now()?)
        .await?;
    Ok((StatusCode::CREATED, Json(saved.into())))
}

/// Get what people wrote to the agent of a run.
#[utoipa::path(
    get,
    path = "/runs/{id}/messages",
    tag = "runs",
    params(("id" = Uuid, Path)),
    responses(
        (status = OK, body = wire::RunMessages),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_run_messages(
    Depends(messages): Depends<Messages>,
    Path(id): Path<Uuid>,
) -> Result<Json<wire::RunMessages>, Failure> {
    let written = messages
        .of_run(RunId::from_uuid(id), moments::now()?)
        .await?;
    Ok(Json(written.into()))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
struct Asked {
    /// Answer as soon as there is a message, or after 25 seconds without one.
    #[serde(default)]
    wait: bool,
}

/// Get the messages that the agent of the run that asks has not read.
#[utoipa::path(
    get,
    path = "/run/messages",
    tag = "runs",
    params(Asked),
    responses(
        (status = OK, body = wire::UnreadMessages),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_unread_messages(
    State(pods): State<Pods>,
    InTime(OwnInTurn(own)): InTime<OwnInTurn>,
    InTime(Depends(messages)): InTime<Depends<Messages>>,
    Query(Asked { wait }): Query<Asked>,
) -> Result<Json<wire::UnreadMessages>, Failure> {
    // Before the first look, so that nothing is saved between the two.
    let mut saved = pin!(pods.signals.follow_saved().take_until(sleep(LONGEST_WAIT)));
    let look = async || {
        let (messages, run) = (messages.clone(), own.run);
        let unread = own.in_turn(async move { messages.unread(run).await });
        Ok::<_, Failure>(unread.await??)
    };
    let mut unread = look().await?;
    while wait && unread.is_empty() && saved.next().await.is_some() {
        unread = look().await?;
    }
    own.open_in_turn(moments::now()?).await?;
    Ok(Json(wire::UnreadMessages {
        items: unread.into_iter().map(Into::into).collect(),
    }))
}

/// Say that the agent of the run that asks read a message. Saying it again is fine.
#[utoipa::path(
    post,
    path = "/run/messages/{id}/read",
    tag = "runs",
    params(("id" = Uuid, Path)),
    responses(
        (status = NO_CONTENT),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn confirm_message(
    own: Own,
    Depends(messages): Depends<Messages>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, Failure> {
    let run = own.open(moments::now()?).await?;
    let _permit = own.admit()?;
    messages.read(run.id, MessageId::from_uuid(id)).await?;
    Ok(StatusCode::NO_CONTENT)
}

impl From<Written> for wire::RunMessages {
    fn from(written: Written) -> Self {
        Self {
            items: written.messages.into_iter().map(Into::into).collect(),
            can_write: written.can_write,
        }
    }
}

impl From<Unread> for wire::UnreadMessage {
    fn from(unread: Unread) -> Self {
        Self {
            id: unread.id.uuid(),
            prompt: steering(&unread.text),
        }
    }
}

impl From<InvalidWords> for Failure {
    fn from(error: InvalidWords) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl From<MessageError> for Failure {
    fn from(error: MessageError) -> Self {
        let code = match error {
            MessageError::NoRun => ErrorCode::RunNotFound,
            MessageError::NotFound => ErrorCode::MessageNotFound,
            MessageError::NotAllowed(_) | MessageError::NotSteered(NotSteered::Independent) => {
                ErrorCode::NotAllowed
            }
            MessageError::NotSteered(NotSteered::Ended) => ErrorCode::RunEnded,
            MessageError::OtherMessage => ErrorCode::InvalidRequest,
            MessageError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
