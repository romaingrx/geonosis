use std::io;

use axum::Router;
use sqlx::PgPool;
use tokio::net::TcpListener;
use utoipa::{OpenApi, openapi};

pub mod database;
mod http;
mod issues;

const PREFIX: &str = "/api";

#[derive(OpenApi)]
#[openapi(info(title = "Geonosis", description = "The API of the Geonosis server"))]
struct Contract;

/// The routes of every subject, each with its part of the contract.
fn subjects() -> [(Router<PgPool>, openapi::OpenApi); 1] {
    [(issues::routes(), issues::Contract::openapi())]
}

pub fn app(pool: PgPool) -> Router {
    let api = subjects()
        .into_iter()
        .fold(Router::new(), |api, (routes, _)| api.merge(routes))
        .fallback(http::unknown_path)
        .method_not_allowed_fallback(http::method_not_allowed);
    Router::new().nest(PREFIX, api).with_state(pool)
}

/// The `OpenAPI` document as JSON.
///
/// # Errors
///
/// Returns an error when the document cannot be written as JSON.
pub fn openapi() -> serde_json::Result<String> {
    subjects()
        .into_iter()
        .fold(Contract::openapi(), |all, (_, part)| all.nest(PREFIX, part))
        .to_pretty_json()
}

/// # Errors
///
/// Returns an error when the listener stops accepting connections.
pub async fn serve(listener: TcpListener, pool: PgPool) -> io::Result<()> {
    axum::serve(listener, app(pool)).await
}
