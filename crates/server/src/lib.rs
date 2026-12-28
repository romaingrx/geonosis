use std::io;

use axum::Router;
use tokio::net::TcpListener;

mod issues;

pub fn app() -> Router {
    Router::new().merge(issues::routes())
}

/// # Errors
///
/// Returns an error when the listener stops accepting connections.
pub async fn serve(listener: TcpListener) -> io::Result<()> {
    axum::serve(listener, app()).await
}
