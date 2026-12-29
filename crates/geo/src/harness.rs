//! A harness is the program that drives a model, such as Claude Code. Each one
//! implements [`Harness`], and nothing else in Geonosis knows which one runs.
//!
//! Most are programs for a terminal. For those, `program::run` does what they share, so a new
//! one only says how to start it and what its output means.

mod claude_code;
mod program;

use std::{io, path::PathBuf};

use async_trait::async_trait;
use num_traits::ToPrimitive as _;
use thiserror::Error;

pub use self::claude_code::ClaudeCode;
use crate::token::TokenFile;

#[async_trait]
pub trait Harness: Send + Sync {
    /// The name in a profile.
    fn name(&self) -> &'static str;

    /// Works on the task until the agent stops. Dropping the future ends the agent. A command
    /// that the agent started can go on, until its pod ends.
    async fn work(&self, task: &Task) -> Result<Finished, HarnessError>;
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Task {
    pub prompt: String,
    /// Where the agent works.
    pub folder: PathBuf,
    pub instructions: Instructions,
    pub model: Model,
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
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ModelAccess {
    /// Through the gateway, which holds the credential of the provider. The token
    /// proves only which run this is, and ends with it.
    Gateway(Gateway),
    /// With the sign-in of the person on their own machine. The harness finds it itself, and
    /// `geo` never reads it.
    OwnSignIn,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Gateway {
    pub url: String,
    pub token: TokenFile,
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
    /// The last message of the agent, which can be empty.
    Answered(String),
    /// The model refused the task.
    Refused,
}

#[derive(Debug, Error)]
pub enum HarnessError {
    #[error("this harness cannot use {0}")]
    Unsupported(&'static str),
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
