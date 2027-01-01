//! Who sends a request of the web page. What they may do is decided by `authorization`.

mod pages;
mod routes;
mod service;
mod store;

use std::sync::Arc;

use kernel::ids::PersonId;
use oauth2::CsrfToken;
use sha2::{Digest as _, Sha256};

pub(crate) use self::{
    routes::{Contract, routes},
    service::Sessions,
};
use crate::github::GitHubSignIn;

/// How the listener for people learns who asks.
#[derive(Clone, Debug)]
pub enum SignIn {
    /// Everyone who reaches it is this person. Only for a listener that other machines cannot reach.
    Off(PersonId),
    GitHub(Arc<GitHubSignIn>),
}

/// The secret of a session, which only its browser keeps.
pub(crate) struct Token(String);

/// What the database keeps of a [`Token`].
pub(crate) struct TokenHash([u8; 32]);

impl Token {
    const BYTES: u32 = 32;

    fn random() -> Self {
        Self(CsrfToken::new_random_len(Self::BYTES).into_secret())
    }

    /// From a cookie. Nobody checked it yet.
    pub(crate) fn presented(text: &str) -> Self {
        Self(text.to_owned())
    }

    /// Only for the cookie.
    pub(crate) fn into_secret(self) -> String {
        self.0
    }

    fn hash(&self) -> TokenHash {
        TokenHash(Sha256::digest(&self.0).into())
    }
}
