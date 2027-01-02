//! Brings what people write from core to the agent. Nothing that goes wrong here stops the agent.

use std::{
    collections::{BTreeSet, VecDeque},
    future::pending,
    sync::{Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use api::messages::UnreadMessage;
use async_trait::async_trait;
use thiserror::Error;
use tokio::time::{error::Elapsed, sleep, timeout};
use uuid::Uuid;

use crate::{
    core::{Core, CoreError},
    harness::{Event, Inbox, Message},
    reason::reason,
};

const PAUSE: Duration = Duration::from_secs(2);

/// How long core may keep the answer of the agent waiting for one more message.
const LAST_QUESTION: Duration = Duration::from_secs(20);

#[derive(Debug, Error)]
enum Missed {
    #[error(transparent)]
    Core(#[from] CoreError),
    #[error("core did not answer in time")]
    Late(#[from] Elapsed),
}

pub(super) struct CoreInbox<'a> {
    core: &'a Core,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    /// Core gives a message until the agent read it, and the agent gets it once.
    seen: BTreeSet<Uuid>,
    waiting: VecDeque<Message>,
    /// What the agent read, and core does not know yet.
    read: BTreeSet<Uuid>,
}

impl<'a> CoreInbox<'a> {
    pub(super) fn new(core: &'a Core) -> Self {
        Self {
            core,
            state: Mutex::default(),
        }
    }

    pub(super) fn note(&self, event: &Event) {
        if let Event::MessageRead { id } = event {
            self.state().read.insert(*id);
        }
    }

    /// Tells core the rest of what the agent read.
    pub(super) async fn finish(&self, limit: Duration) {
        let confirmed = timeout(limit, self.confirm()).await;
        if let Err(missed) = confirmed.map_err(Missed::from).flatten() {
            log(&missed);
        }
    }

    async fn confirm(&self) -> Result<(), Missed> {
        loop {
            let first = self.state().read.first().copied();
            let Some(message) = first else {
                return Ok(());
            };
            self.core.confirm(message).await?;
            self.state().read.remove(&message);
        }
    }

    async fn ask(&self) -> Result<(), Missed> {
        self.confirm().await?;
        let unread = self.core.unread_messages().await?;
        let mut state = self.state();
        for UnreadMessage { id, prompt } in unread.items {
            if state.seen.insert(id) {
                state.waiting.push_back(Message { id, prompt });
            }
        }
        drop(state);
        Ok(())
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[async_trait]
impl Inbox for CoreInbox<'_> {
    async fn next(&self) -> Message {
        let lost = loop {
            let waiting = self.state().waiting.pop_front();
            if let Some(message) = waiting {
                return message;
            }
            sleep(PAUSE).await;
            match self.ask().await {
                Ok(()) => {}
                Err(Missed::Core(error)) if error.can_go_away() => {}
                Err(error) => break error,
            }
        };
        log(&lost);
        pending().await
    }

    async fn last(&self) -> Option<Message> {
        let asked = timeout(LAST_QUESTION, self.ask()).await;
        if let Err(missed) = asked.map_err(Missed::from).flatten() {
            log(&missed);
        }
        self.state().waiting.pop_front()
    }
}

#[expect(clippy::print_stderr, reason = "it is the log of the pod")]
fn log(error: &Missed) {
    eprintln!("a message to the agent can be missing: {}", reason(error));
}
