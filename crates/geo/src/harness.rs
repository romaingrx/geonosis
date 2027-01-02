//! A harness is the program that drives a model, such as Claude Code. Each one
//! implements [`Harness`], and nothing else in Geonosis knows which one runs.
//!
//! Most are programs for a terminal. For those, `program::run` does what they share, so a new
//! one only says how to start it and what its output means.

mod claude_code;
mod program;

use std::{collections::BTreeMap, fmt, io, path::PathBuf};

use api::runs::{ADDRESS, TOKEN_FILE};
use async_trait::async_trait;
use num_traits::ToPrimitive as _;
use serde_json::Value;
use thiserror::Error;
use uuid::Uuid;

pub use self::claude_code::ClaudeCode;
use crate::token::TokenFile;

#[async_trait]
pub trait Harness: Send + Sync {
    /// The name in a profile.
    fn name(&self) -> &'static str;

    /// Works on the task until the agent stops. Dropping the future ends the agent. A command
    /// that the agent started can go on, until its pod ends.
    async fn work(
        &self,
        task: &Task,
        inbox: &dyn Inbox,
        on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError>;

    /// What it saved of the conversation until now, also while it works.
    async fn session(&self) -> io::Result<Session>;
}

/// What people write to the agent while it works. A harness gives each message to the agent
/// once and in order, and tells with [`Event::MessageRead`] when the agent read it.
#[async_trait]
pub trait Inbox: Send + Sync {
    /// Waits for the next one. Dropping the future loses no message.
    async fn next(&self) -> Message;

    /// The next one that is there now. A harness asks when the agent gave its answer, which
    /// counts only when nothing came.
    async fn last(&self) -> Option<Message>;
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Message {
    pub id: Uuid,
    pub prompt: String,
}

/// Files to which the harness only adds, as paths inside the folder.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Session {
    pub folder: PathBuf,
    pub files: Vec<PathBuf>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Task {
    pub prompt: String,
    pub folder: PathBuf,
    /// The JSON Schema of the answer.
    pub schema: Value,
    pub model: Model,
    /// Its tools come on top of those of the harness.
    pub tools: Option<ToolServer>,
}

/// How to start the server of [`crate::tools`].
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ToolServer {
    pub program: PathBuf,
    pub arguments: Vec<String>,
    pub environment: BTreeMap<String, String>,
}

impl ToolServer {
    pub(crate) fn new(program: PathBuf, address: String, token: &TokenFile) -> Self {
        let token = token.path().display().to_string();
        Self {
            program,
            arguments: vec!["serve-tools".to_owned()],
            environment: [(ADDRESS, address), (TOKEN_FILE, token)]
                .map(|(name, value)| (name.to_owned(), value))
                .into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Model {
    /// The only one that the harness may use. It must not go on with another model
    /// when this one refuses.
    pub name: String,
    pub effort: Option<String>,
    pub gateway: Gateway,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Gateway {
    pub url: String,
    pub token: TokenFile,
}

/// The words are those of the Agent Client Protocol.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Event {
    /// The harness wrote something, and may have saved more of the conversation.
    Output,
    ToolCall {
        id: String,
        name: String,
    },
    ToolCallUpdate {
        id: String,
        status: ToolStatus,
    },
    MessageRead {
        id: Uuid,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ToolStatus {
    Completed,
    Failed,
}

pub type OnEvent<'a> = dyn FnMut(Event) + Send + 'a;

impl fmt::Display for Event {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Output => write!(f, "output"),
            Self::ToolCall { id, name } => write!(f, "{id} {} started", name.escape_debug()),
            Self::ToolCallUpdate { id, status } => match status {
                ToolStatus::Completed => write!(f, "{id} completed"),
                ToolStatus::Failed => write!(f, "{id} failed"),
            },
            Self::MessageRead { id } => write!(f, "message {id} read"),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Finished {
    pub ending: Ending,
    /// The model that the provider says it used. None when it never answered.
    pub model: Option<String>,
    /// In millionths of a US dollar, as the harness estimates it. None when it does not say.
    pub cost_micro_usd: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Ending {
    /// JSON in the shape of the schema.
    Answered(String),
    Refused,
}

#[derive(Debug, Error)]
pub enum HarnessError {
    #[error("cannot run the harness")]
    Run(#[from] io::Error),
    #[error("cannot read or write the JSON of the harness")]
    Json(#[from] serde_json::Error),
    #[error("the harness broke off: {0}")]
    Broken(String),
}

fn micro_usd(usd: f64) -> Result<i64, HarnessError> {
    (usd * 1e6)
        .round()
        .to_i64()
        .ok_or_else(|| HarnessError::Broken(format!("it cannot have cost {usd} dollars")))
}
