//! What a person writes to an agent while it works.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::times::Timestamp;

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewMessage {
    /// Chosen by who sends it, so that a message sent twice is one message.
    pub id: Uuid,
    #[schema(min_length = 1, max_length = 4_000)]
    pub text: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Message {
    /// Also the id of the event in the conversation where the agent read it.
    pub id: Uuid,
    /// The run that it was written to.
    pub run: Uuid,
    pub text: String,
    /// The login of the person who wrote it.
    pub by: String,
    pub at: Timestamp,
    /// None until an agent read it.
    #[schema(required)]
    pub read: Option<MessageRead>,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MessageRead {
    /// A later run of the same job, when the first one ended before its agent read it.
    pub run: Uuid,
    pub at: Timestamp,
}

/// Everything that was written to a run or read by it, from old to new.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RunMessages {
    pub items: Vec<Message>,
    /// Whether whoever asks can write to the agent now.
    pub can_write: bool,
}

/// What the agent of a run has to read next, from old to new.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UnreadMessages {
    pub items: Vec<UnreadMessage>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UnreadMessage {
    pub id: Uuid,
    /// What the agent gets: the words of the person, after a sentence of core about them.
    pub prompt: String,
}
