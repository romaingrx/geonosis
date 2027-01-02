//! Who sends a request of the web page. What they may do is decided by `authorization`.

mod pages;
mod routes;
mod service;
mod settings;
mod store;

use std::sync::Arc;

use auth::github::GitHubSignIn;
use kernel::ids::PersonId;

pub(crate) use self::{
    routes::{Contract, routes},
    service::Sessions,
    settings::{GITHUB_LIMIT, SESSION, WAY_BACK},
};

/// How the listener for people learns who asks.
#[derive(Clone, Debug)]
pub enum SignIn {
    /// Everyone who reaches it is this person. Only for a listener that other machines cannot reach.
    Off(PersonId),
    GitHub(Arc<GitHubSignIn>),
}
