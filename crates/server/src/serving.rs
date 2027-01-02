//! Listens until the program has to stop.

use std::{convert::Infallible, io, sync::Arc};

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
    authentication::SignIn,
    conversations::Conversations,
    github::GitHub,
    http::REQUEST_LIMIT,
    products::Products,
    reconciler::ProductPods,
    signals::Signals,
    tokens::Tokens,
};

/// Two addresses, so that the network can keep pods away from the one for people.
#[derive(Debug)]
pub struct Listeners {
    pub people: ForPeople,
    /// None on a machine without pods.
    pub pods: Option<ForPods>,
}

#[derive(Debug)]
pub struct ForPeople {
    pub listener: TcpListener,
    pub sign_in: SignIn,
    pub github: GitHub,
}

#[derive(Debug)]
pub struct ForPods {
    pub listener: TcpListener,
    pub tokens: Arc<dyn Tokens>,
    pub product_pods: Arc<dyn ProductPods>,
    pub products: Products,
    pub github: GitHub,
}

/// Answers requests, and lets core work, until the program gets a signal to stop. Open requests
/// end first. Core can stop at any moment.
///
/// # Errors
///
/// Returns an error when the program cannot wait for signals.
pub async fn serve(
    listeners: Listeners,
    pool: PgPool,
    conversations: Conversations,
    core: impl Future<Output = Infallible>,
) -> io::Result<()> {
    let for_people = listeners.people;
    let signals = Signals::default();
    let relay_pool = pool.clone();
    let people_app = people_app(
        pool.clone(),
        for_people.sign_in,
        for_people.github,
        conversations.clone(),
        signals.clone(),
    );
    let stop_people = stop_signal()?;
    let stop_signals = signals.clone();
    let people = axum::serve(for_people.listener, people_app).with_graceful_shutdown(async move {
        stop_people.await;
        stop_signals.end();
    });
    let for_pods = signals.clone();
    let stop_pods = stop_signal()?;
    let pods = async {
        match listeners.pods {
            Some(ForPods {
                listener,
                tokens,
                product_pods,
                products,
                github,
            }) => {
                axum::serve(
                    listener,
                    pods_app(
                        pool,
                        tokens,
                        product_pods,
                        products,
                        github,
                        conversations,
                        for_pods,
                    ),
                )
                .with_graceful_shutdown(stop_pods)
                .await
            }
            None => Ok(()),
        }
    };
    let stop_core = stop_signal()?;
    let core = async {
        select! {
            never = core => match never {},
            never = signals.relay(&relay_pool) => never,
            () = stop_core => Ok(()),
        }
    };
    let stop = stop_signal()?;
    // axum would wait forever for a connection that never sends the rest of its request. A git
    // call that this cuts off is repeated by `geo`.
    let last_answer = async {
        stop.await;
        sleep(REQUEST_LIMIT).await;
    };
    select! {
        ended = async { try_join!(people.into_future(), pods, core) } => ended.map(|_| ()),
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
