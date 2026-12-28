use std::io;

use axum::Router;
use sqlx::PgPool;
use tokio::net::TcpListener;
use utoipa::OpenApi;

pub mod database;
mod http;
mod issues;

#[derive(OpenApi)]
#[openapi(info(title = "Geonosis", description = "The API of the Geonosis server"))]
struct Contract;

pub fn app(pool: PgPool) -> Router {
    Router::new()
        .nest("/api", issues::routes())
        .with_state(pool)
}

/// The `OpenAPI` document as JSON.
///
/// # Errors
///
/// Returns an error when the document cannot be written as JSON.
pub fn openapi() -> serde_json::Result<String> {
    Contract::openapi()
        .nest("/api", issues::Contract::openapi())
        .to_pretty_json()
}

/// # Errors
///
/// Returns an error when the listener stops accepting connections.
pub async fn serve(listener: TcpListener, pool: PgPool) -> io::Result<()> {
    axum::serve(listener, app(pool)).await
}
