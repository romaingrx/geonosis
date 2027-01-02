//! What people write to agents at work.

mod routes;
mod service;
mod store;

use api::{messages as wire, times::Timestamp};
use kernel::{
    ids::{MessageId, PersonId, RunId},
    messages::Words,
};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

pub(crate) use self::routes::{Contract, PodContract, pod_routes, routes, waiting_routes};
pub use self::service::{MessageError, Messages};
use crate::{
    history::{self, Subject},
    keys::Key as _,
    people::Login,
};

pub(crate) struct Message {
    id: MessageId,
    run: RunId,
    text: String,
    /// Who wrote it, and their login.
    person: PersonId,
    by: Login,
    at: OffsetDateTime,
    read: Option<Read>,
}

/// The run whose agent read it, and when.
struct Read {
    run: RunId,
    at: OffsetDateTime,
}

/// What an agent has still to read.
struct Unread {
    id: MessageId,
    text: String,
}

/// The row of the message holds every word.
#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum MessageFact {
    #[serde(rename = "message.written")]
    Written { run: Uuid },
    #[serde(rename = "message.read")]
    Read,
}

impl Subject for MessageId {
    type Fact = MessageFact;

    const KIND: &'static str = "message";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.uuid().to_string()
    }

    /// The agent reads the message itself.
    fn told(fact: &MessageFact) -> Option<history::Message> {
        match fact {
            MessageFact::Written { .. } | MessageFact::Read => None,
        }
    }
}

impl Message {
    /// Whether it is this one, sent again.
    fn is(&self, run: RunId, person: PersonId, words: &Words) -> bool {
        self.run == run && self.person == person && self.text == words.as_str()
    }

    fn is_read_by(&self, run: RunId) -> bool {
        self.read.as_ref().is_some_and(|read| read.run == run)
    }
}

impl From<Message> for wire::Message {
    fn from(message: Message) -> Self {
        Self {
            id: message.id.uuid(),
            run: message.run.uuid(),
            text: message.text,
            by: message.by.as_str().to_owned(),
            at: Timestamp(message.at),
            read: message.read.map(|read| wire::MessageRead {
                run: read.run.uuid(),
                at: Timestamp(read.at),
            }),
        }
    }
}
