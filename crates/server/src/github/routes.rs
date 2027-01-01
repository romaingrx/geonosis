//! The page on this machine from which a person makes the app, and the way back from GitHub.

use std::{io, sync::Arc};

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
    sync::{Mutex, Notify},
};

use super::{
    app_files::{AppFiles, AppFilesError},
    registration::Registration,
};

#[derive(Debug, Error)]
pub enum RegisterError {
    #[error("cannot show the page: {0}")]
    Serve(#[from] io::Error),
    #[error(transparent)]
    Files(#[from] AppFilesError),
    #[error("the page ended before there was an app")]
    Ended,
}

struct Start {
    registration: Registration,
    files: AppFiles,
    /// The page where the app is installed.
    result: Mutex<Option<Result<String, AppFilesError>>>,
    is_over: Notify,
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
/// Returns an error when the page cannot be shown or the app cannot be saved.
pub async fn register(
    listener: TcpListener,
    registration: Registration,
    files: AppFiles,
) -> Result<String, RegisterError> {
    let start = Arc::new(Start {
        registration,
        files,
        result: Mutex::default(),
        is_over: Notify::new(),
    });
    let app = Router::new()
        .route("/created", get(created))
        .route("/{secret}", get(page))
        .with_state(Arc::clone(&start));
    let over = Arc::clone(&start);
    axum::serve(listener, app)
        .with_graceful_shutdown(async move { over.is_over.notified().await })
        .await?;
    let result = start.result.lock().await.take();
    Ok(result.ok_or(RegisterError::Ended)??)
}

async fn page(
    State(start): State<Arc<Start>>,
    Path(secret): Path<String>,
) -> Result<Html<String>, Refusal> {
    check(&start, &secret)?;
    let html = start.registration.html();
    html.map(Html)
        .map_err(|error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()))
}

async fn created(
    State(start): State<Arc<Start>>,
    Query(back): Query<Back>,
) -> Result<Redirect, Refusal> {
    check(&start, &back.state)?;
    // A browser can ask twice.
    let mut result = start.result.lock().await;
    let app = start
        .registration
        .exchange(&back.code)
        .await
        .map_err(|error| {
            let text = format!("{error}\nLoad this page again to try once more.");
            (StatusCode::BAD_GATEWAY, text)
        })?;
    let page = app.install_page();
    let saved = start.files.save(&app);
    let answer = match &saved {
        Ok(()) => Ok(Redirect::to(&page)),
        Err(error) => Err((StatusCode::INTERNAL_SERVER_ERROR, error.to_string())),
    };
    *result = Some(saved.map(|()| page));
    start.is_over.notify_one();
    answer
}

fn check(start: &Start, secret: &str) -> Result<(), Refusal> {
    if start.registration.is_ours(secret) {
        Ok(())
    } else {
        let text = "This address is not the one that the command printed.";
        Err((StatusCode::NOT_FOUND, text.to_owned()))
    }
}
