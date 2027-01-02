use std::time::Duration;

use api::signals::Signal;
use axum::{
    Router,
    extract::State,
    response::{
        Sse,
        sse::{Event, KeepAlive},
    },
    routing::get,
};
use futures_util::{Stream, StreamExt as _, stream};
use tokio::time::sleep;
use utoipa::OpenApi;

use crate::{context::Context, http::UsualErrors, state::People};

/// A page then asks again, so that one which is signed out gets no more.
const LONGEST: Duration = Duration::from_mins(5);

#[derive(OpenApi)]
#[openapi(paths(follow_signals))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new().route("/signals", get(follow_signals))
}

/// Hear what changes, as long as the page is open. The server ends it now and then.
#[utoipa::path(
    get,
    path = "/signals",
    tag = "signals",
    responses(
        (status = OK, body = Signal, content_type = "text/event-stream"),
        UsualErrors,
    ),
)]
async fn follow_signals(
    State(people): State<People>,
    _signed_in: Context,
) -> Sse<impl Stream<Item = Result<Event, axum::Error>>> {
    let signals = stream::iter([Signal::Anything])
        .chain(people.signals.follow())
        .take_until(sleep(LONGEST));
    Sse::new(signals.map(|signal| Event::default().json_data(signal)))
        .keep_alive(KeepAlive::default())
}
