//! How a pod proves which run it works for.

use std::fmt::Debug;

use async_trait::async_trait;
use kernel::ids::RunId;

use crate::reconciler::OutsideError;

/// Whom a token is for. It is worth nothing for anybody else.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Audience {
    Core,
    Gateway,
}

#[async_trait]
pub trait Tokens: Debug + Send + Sync {
    /// The run whose pod holds this token. None when no pod of a run has it now.
    async fn run(&self, token: &str, audience: Audience) -> Result<Option<RunId>, OutsideError>;
}
