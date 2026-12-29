//! Listens until the program has to stop.

use std::io;

use kernel::ids::PersonId;
use sqlx::PgPool;
use tokio::{
    net::TcpListener,
    select,
    signal::unix::{SignalKind, signal},
    time::sleep,
    try_join,
};

use crate::{
    app::{people_app, pods_app},
    http::REQUEST_LIMIT,
};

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
        sleep(REQUEST_LIMIT).await;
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
