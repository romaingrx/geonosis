//! Tells open pages what changed, so that they do not ask again and again. Postgres passes each
//! signal on when its change is committed, also to another server.

mod routes;
mod store;

use std::{convert::Infallible, time::Duration};

use api::signals::Signal;
use futures_util::{Stream, StreamExt as _, stream};
use sqlx::{
    PgPool,
    postgres::{PgListener, PgPoolOptions},
};
use tokio::{
    sync::broadcast::{self, error::RecvError},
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

#[derive(Clone, Debug)]
enum Heard {
    Signal(Signal),
    /// The server stops.
    End,
}

/// Brings the signals of Postgres to every open page over one connection.
#[derive(Clone, Debug)]
pub struct Signals(broadcast::Sender<Heard>);

impl Default for Signals {
    fn default() -> Self {
        Self(broadcast::Sender::new(MOST_WAITING))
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
        listener.listen(CHANNEL).await?;
        self.pass_on(Heard::Signal(Signal::Anything));
        loop {
            let signal = match listener.try_recv().await? {
                Some(notification) => serde_json::from_str(notification.payload())
                    .map_err(|error| sqlx::Error::Decode(error.into()))?,
                // The connection broke, and is back.
                None => Signal::Anything,
            };
            self.pass_on(Heard::Signal(signal));
        }
    }

    pub(crate) fn end(&self) {
        self.pass_on(Heard::End);
    }

    fn pass_on(&self, heard: Heard) {
        // It fails only when no page is open.
        drop(self.0.send(heard));
    }

    fn follow(&self) -> impl Stream<Item = Signal> + use<> {
        let heard = stream::unfold(self.0.subscribe(), async |mut signals| {
            let signal = match signals.recv().await {
                Ok(Heard::Signal(signal)) => signal,
                Err(RecvError::Lagged(_)) => Signal::Anything,
                Ok(Heard::End) | Err(RecvError::Closed) => return None,
            };
            Some((signal, signals))
        });
        stream::iter([Signal::Anything]).chain(heard)
    }
}
