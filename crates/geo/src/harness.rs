//! A harness is the program that drives a model, such as Claude Code. Each one
//! implements [`Harness`], and nothing else in Geonosis knows which one runs.

use std::{error::Error, fmt, path::PathBuf, time::Duration};

use async_trait::async_trait;
use thiserror::Error;

#[async_trait]
pub trait Harness: Send + Sync {
    /// The name in a profile.
    fn name(&self) -> &'static str;

    /// Works on the task until the agent stops. Dropping the future ends the agent.
    async fn work(&self, task: &Task) -> Result<Finished, HarnessError>;
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Task {
    pub prompt: String,
    /// Where the agent works.
    pub folder: PathBuf,
    pub instructions: Instructions,
    pub model: Model,
    pub limit: Duration,
}

/// Which instructions, settings and hooks the harness loads.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Instructions {
    /// Those of the repo, for an agent that works on it.
    OfTheRepo,
    /// Only this text, for an agent that judges a change. A hook of the change must
    /// not run where the change is judged.
    Only(String),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Model {
    /// The only one that the harness may use. It must not go on with another model
    /// when this one refuses.
    pub name: String,
    pub effort: Option<String>,
    pub access: ModelAccess,
}

/// How the harness reaches the model.
#[derive(Clone, PartialEq, Eq)]
pub enum ModelAccess {
    /// Through the gateway, which holds the credential of the provider. The token
    /// proves only which run this is, and ends with it.
    Gateway { url: String, token: String },
    /// With the sign-in of the person on their own machine. The harness finds it itself, and
    /// `geo` never reads it.
    OwnSignIn,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Finished {
    /// The last message of the agent.
    pub answer: String,
    /// The model that the provider says it used.
    pub model: String,
}

#[derive(Debug, Error)]
pub enum HarnessError {
    #[error("this harness cannot use {0}")]
    Unsupported(String),
    #[error("the model refused the task")]
    Refused,
    #[error("the agent did not stop in time")]
    TimedOut,
    #[error("the harness failed: {0}")]
    Failed(#[source] Box<dyn Error + Send + Sync>),
}

impl fmt::Debug for ModelAccess {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Gateway { url, token: _ } => f
                .debug_struct("Gateway")
                .field("url", url)
                .finish_non_exhaustive(),
            Self::OwnSignIn => f.write_str("OwnSignIn"),
        }
    }
}
