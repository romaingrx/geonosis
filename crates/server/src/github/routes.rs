//! The page on this machine from which a person makes the app, and the way back from GitHub.

use std::{pin::pin, sync::Arc};

use axum::{
    Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{Html, Redirect},
    routing::get,
};
use serde::Deserialize;
use thiserror::Error;
use tokio::{
    net::TcpListener,
    select,
    sync::{mpsc, oneshot},
    time::timeout,
};

use super::{
    SILENCE,
    app_files::{AppFiles, AppFilesError},
    registration::Registration,
};

#[derive(Debug, Error)]
pub enum RegisterError {
    #[error(transparent)]
    Files(#[from] AppFilesError),
    #[error("the page ended before there was an app")]
    Ended,
}

#[derive(Clone)]
struct Page {
    registration: Arc<Registration>,
    codes: mpsc::Sender<Code>,
}

/// What GitHub gave the browser. The answer is where the browser goes next.
struct Code {
    text: String,
    answer: oneshot::Sender<Result<Redirect, Refusal>>,
}

#[derive(Deserialize)]
struct Back {
    code: String,
    state: String,
}

type Refusal = (StatusCode, String);

/// Waits until the person made the app, and returns the page where they install it.
///
/// # Errors
///
/// Returns an error when the app cannot be saved.
pub async fn register(
    listener: TcpListener,
    registration: Registration,
    files: AppFiles,
) -> Result<String, RegisterError> {
    let registration = Arc::new(registration);
    let (codes, received) = mpsc::channel(1);
    let app = Router::new()
        .route("/created", get(created))
        .route("/{secret}", get(page))
        .with_state(Page {
            registration: Arc::clone(&registration),
            codes,
        });
    let (stop, stopped) = oneshot::channel::<()>();
    let server = axum::serve(listener, app).with_graceful_shutdown(async { drop(stopped.await) });
    let mut server = pin!(server.into_future());
    let saved = select! {
        _ = &mut server => return Err(RegisterError::Ended),
        saved = save_first(&registration, &files, received) => saved,
    };
    drop(stop);
    // The app is saved, also when a connection does not end.
    drop(timeout(SILENCE, server).await);
    saved
}

/// Not in the route, because GitHub gives a key once, and a browser can leave before it came.
async fn save_first(
    registration: &Registration,
    files: &AppFiles,
    mut codes: mpsc::Receiver<Code>,
) -> Result<String, RegisterError> {
    while let Some(Code { text, answer }) = codes.recv().await {
        let app = match registration.exchange(&text).await {
            Ok(app) => app,
            Err(error) => {
                let message = format!(
                    "{error}\nLoad this page again, or begin again at the address that the command printed."
                );
                drop(answer.send(Err((StatusCode::BAD_GATEWAY, message))));
                continue;
            }
        };
        let saved = files.save(&app).map(|()| app.install_page());
        drop(answer.send(match &saved {
            Ok(page) => Ok(Redirect::to(page)),
            Err(error) => Err((StatusCode::INTERNAL_SERVER_ERROR, error.to_string())),
        }));
        return Ok(saved?);
    }
    Err(RegisterError::Ended)
}

async fn page(
    State(Page { registration, .. }): State<Page>,
    Path(secret): Path<String>,
) -> Result<Html<String>, Refusal> {
    check(&registration, &secret)?;
    let html = registration.html();
    html.map(Html)
        .map_err(|error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()))
}

async fn created(
    State(Page {
        registration,
        codes,
    }): State<Page>,
    Query(back): Query<Back>,
) -> Result<Redirect, Refusal> {
    check(&registration, &back.state)?;
    let (answer, answered) = oneshot::channel();
    let code = Code {
        text: back.code,
        answer,
    };
    // When nobody takes it any more, nobody answers either.
    drop(codes.send(code).await);
    answered.await.unwrap_or_else(|_ended| {
        let text = "The command ended. Its output says what to do next.";
        Err((StatusCode::GONE, text.to_owned()))
    })
}

fn check(registration: &Registration, secret: &str) -> Result<(), Refusal> {
    if registration.is_ours(secret) {
        Ok(())
    } else {
        let text = "This address is not the one that the command printed.";
        Err((StatusCode::NOT_FOUND, text.to_owned()))
    }
}
