//! Tells open pages what changed, so that they do not ask again and again. Postgres passes each
//! signal on when its change is committed, also to another server.

mod routes;
mod store;

use std::{
    convert::Infallible,
    io::{self, ErrorKind},
    time::Duration,
};

use api::signals::Signal;
use futures_util::{Stream, StreamExt as _, future::ready, stream};
use sqlx::{
    PgPool,
    postgres::{PgListener, PgPoolOptions},
};
use tokio::{
    sync::{
        broadcast::{self, error::RecvError},
        watch,
    },
    time::sleep,
};

pub(crate) use self::{
    routes::{Contract, routes},
    store::send,
};
use crate::reports::report;

const CHANNEL: &str = "signal";

/// A page that is further behind reads everything again.
const MOST_WAITING: usize = 256;

const BEFORE_NEXT_TRY: Duration = Duration::from_secs(1);

/// Brings the signals of Postgres to every open page over one connection.
#[derive(Clone, Debug)]
pub struct Signals {
    to_pages: broadcast::Sender<Signal>,
    is_ended: watch::Sender<bool>,
}

impl Default for Signals {
    fn default() -> Self {
        Self {
            to_pages: broadcast::Sender::new(MOST_WAITING),
            is_ended: watch::Sender::new(false),
        }
    }
}

impl Signals {
    /// Works until the future is dropped.
    pub async fn relay(&self, pool: &PgPool) -> ! {
        loop {
            let Err(error) = self.listen(pool).await;
            report(&error);
            sleep(BEFORE_NEXT_TRY).await;
        }
    }

    async fn listen(&self, pool: &PgPool) -> sqlx::Result<Infallible> {
        // Not one of the connections that requests share.
        let own = PgPoolOptions::new()
            .max_connections(1)
            .connect_lazy_with(pool.connect_options().as_ref().clone());
        let mut listener = PgListener::connect_with(&own).await?;
        // Its own way to connect again has no pause.
        listener.eager_reconnect(false);
        listener.listen(CHANNEL).await?;
        self.pass_on(Signal::Anything);
        loop {
            let notification = listener
                .try_recv()
                .await?
                .ok_or_else(|| io::Error::from(ErrorKind::ConnectionReset))?;
            let signal = serde_json::from_str(notification.payload())
                .map_err(|error| sqlx::Error::Decode(error.into()))?;
            self.pass_on(signal);
        }
    }

    /// Ends every stream, also one that opens later.
    pub(crate) fn end(&self) {
        self.is_ended.send_replace(true);
    }

    fn pass_on(&self, signal: Signal) {
        // It fails only when no page is open.
        drop(self.to_pages.send(signal));
    }

    /// Something was saved. Those that wait together are one.
    pub(crate) fn follow_saved(&self) -> impl Stream<Item = ()> + use<> {
        let saved = |signal: &Signal| ready(matches!(signal, Signal::Saved | Signal::Anything));
        self.follow()
            .filter(saved)
            .ready_chunks(MOST_WAITING)
            .map(drop)
    }

    /// From this call on.
    fn follow(&self) -> impl Stream<Item = Signal> + use<> {
        let heard = stream::unfold(self.to_pages.subscribe(), async |mut signals| {
            let signal = match signals.recv().await {
                Ok(signal) => signal,
                Err(RecvError::Lagged(_)) => Signal::Anything,
                Err(RecvError::Closed) => return None,
            };
            Some((signal, signals))
        });
        let mut is_ended = self.is_ended.subscribe();
        heard.take_until(async move { drop(is_ended.wait_for(|is_ended| *is_ended).await) })
    }
}
