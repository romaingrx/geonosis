use std::io;

use axum::Router;
use kernel::ids::PersonId;
use sqlx::PgPool;
use tokio::{net::TcpListener, try_join};
use utoipa::{OpenApi, openapi};

use self::state::People;

pub mod claims;
pub mod database;
pub mod decisions;
pub mod events;
mod gateway;
pub mod goals;
pub mod history;
mod http;
pub mod issues;
mod keys;
pub mod maps;
mod moments;
mod pages;
pub mod people;
pub mod products;
pub mod run_tokens;
pub mod runs;
mod state;
pub mod steps;
mod wire;

const PREFIX: &str = "/api";

#[derive(OpenApi)]
#[openapi(info(title = "Geonosis", description = "The API of the Geonosis server"))]
struct Contract;

/// The routes of every subject for people, each with its part of the contract.
fn subjects() -> Vec<(Router<People>, openapi::OpenApi)> {
    vec![(issues::routes(), issues::Contract::openapi())]
}

/// The same for the pods of runs, and for the gateway that serves them.
fn pod_subjects() -> Vec<(Router<PgPool>, openapi::OpenApi)> {
    vec![(gateway::routes(), gateway::Contract::openapi())]
}

/// The API for the web page and for `geo` on a person's own machine.
pub fn people_app(pool: PgPool, person: PersonId) -> Router {
    nest(subjects()).with_state(People { pool, person })
}

/// The API for the pods of runs. What is made for people does not exist here, so a
/// pod cannot approve anything.
pub fn pods_app(pool: PgPool) -> Router {
    nest(pod_subjects()).with_state(pool)
}

fn nest<S: Clone + Send + Sync + 'static>(
    subjects: Vec<(Router<S>, openapi::OpenApi)>,
) -> Router<S> {
    let api = subjects
        .into_iter()
        .fold(Router::new(), |api, (routes, _)| api.merge(routes))
        .fallback(http::unknown_path)
        .method_not_allowed_fallback(http::method_not_allowed);
    Router::new().nest(PREFIX, api)
}

/// The `OpenAPI` document of both sides as JSON.
///
/// # Errors
///
/// Returns an error when the document cannot be written as JSON.
pub fn openapi() -> serde_json::Result<String> {
    let people = subjects().into_iter().map(|(_, part)| part);
    let pods = pod_subjects().into_iter().map(|(_, part)| part);
    people
        .chain(pods)
        .fold(Contract::openapi(), |all, part| all.nest(PREFIX, part))
        .to_pretty_json()
}

/// Two addresses, so that the network can keep pods away from the one for people.
#[derive(Debug)]
pub struct Listeners {
    pub people: TcpListener,
    pub pods: TcpListener,
}

/// # Errors
///
/// Returns an error when a listener stops accepting connections.
pub async fn serve(listeners: Listeners, pool: PgPool, person: PersonId) -> io::Result<()> {
    let people = axum::serve(listeners.people, people_app(pool.clone(), person));
    let pods = axum::serve(listeners.pods, pods_app(pool));
    try_join!(people.into_future(), pods.into_future())?;
    Ok(())
}
