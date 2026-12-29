use std::io;

use axum::{Router, middleware};
use kernel::ids::PersonId;
use sqlx::PgPool;
use tokio::{
    net::TcpListener,
    select,
    signal::unix::{SignalKind, signal},
    time::sleep,
    try_join,
};
use utoipa::{OpenApi, openapi};

use self::state::People;

pub mod authorization;
pub mod claims;
mod columns;
pub mod context;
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
pub mod numbers;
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
        .method_not_allowed_fallback(http::method_not_allowed);
    Router::new()
        .nest(PREFIX, api)
        .fallback(http::unknown_path)
        .layer(middleware::from_fn(http::limit_time))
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

/// Answers requests until the program gets a signal to stop. Open requests end first.
///
/// # Errors
///
/// Returns an error when the program cannot wait for signals.
pub async fn serve(listeners: Listeners, pool: PgPool, person: PersonId) -> io::Result<()> {
    let people = axum::serve(listeners.people, people_app(pool.clone(), person))
        .with_graceful_shutdown(stop_signal()?);
    let pods = axum::serve(listeners.pods, pods_app(pool)).with_graceful_shutdown(stop_signal()?);
    let stop = stop_signal()?;
    // By then every request that arrived before the signal has its answer. axum would wait
    // forever for a connection that never sends the rest of its request.
    let last_answer = async {
        stop.await;
        sleep(http::REQUEST_LIMIT).await;
    };
    select! {
        ended = async { try_join!(people.into_future(), pods.into_future()) } => ended.map(|_| ()),
        () = last_answer => Ok(()),
    }
}

fn stop_signal() -> io::Result<impl Future<Output = ()>> {
    let mut terminate = signal(SignalKind::terminate())?;
    let mut interrupt = signal(SignalKind::interrupt())?;
    Ok(async move {
        select! {
            _ = terminate.recv() => {}
            _ = interrupt.recv() => {}
        }
    })
}
