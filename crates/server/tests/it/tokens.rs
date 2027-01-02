//! The tokens and the address of pods in memory, for the tests of what pods can ask.

use std::{collections::BTreeMap, io, net::SocketAddr, sync::Arc};

use async_trait::async_trait;
use axum::Router;
use kernel::ids::RunId;
use server::{
    github::GitHub,
    products::Products,
    reconciler::{OutsideError, ProductPods},
    signals::Signals,
    tokens::{Audience, Tokens},
};
use sqlx::PgPool;

use crate::conversations::conversations;

#[derive(Clone, Debug, Default)]
pub(crate) struct Known {
    pub(crate) runs: BTreeMap<&'static str, (RunId, Audience)>,
    pub(crate) is_down: bool,
}

pub(crate) const OF_CORE: &str = "of-core";
pub(crate) const OF_THE_GATEWAY: &str = "of-the-gateway";

impl Known {
    /// Both tokens of the pod of this run.
    pub(crate) fn of(run: RunId) -> Self {
        Self {
            runs: [
                (OF_CORE, (run, Audience::Core)),
                (OF_THE_GATEWAY, (run, Audience::Gateway)),
            ]
            .into(),
            is_down: false,
        }
    }
}

#[async_trait]
impl Tokens for Known {
    async fn run(&self, token: &str, audience: Audience) -> Result<Option<RunId>, OutsideError> {
        if self.is_down {
            return Err(OutsideError::Failed(io::Error::other("down").into()));
        }
        let known = self.runs.get(token);
        Ok(known.and_then(|(run, of)| (*of == audience).then_some(*run)))
    }
}

/// Where the product of every run answers.
#[derive(Clone, Copy, Debug)]
pub(crate) struct ProductAt(pub(crate) Option<SocketAddr>);

#[async_trait]
impl ProductPods for ProductAt {
    async fn address(&self, _run: RunId) -> Result<Option<SocketAddr>, OutsideError> {
        Ok(self.0)
    }
}

/// The side for pods, where nobody has a token.
pub(crate) fn pods_app(pool: PgPool) -> Router {
    pods_app_with(pool, Known::default(), Products::default())
}

pub(crate) fn pods_app_with(pool: PgPool, known: Known, products: Products) -> Router {
    let nowhere = Arc::new(ProductAt(None));
    let github = GitHub::default();
    server::pods_app(
        pool,
        Arc::new(known),
        nowhere,
        products,
        github,
        conversations(),
        Signals::default(),
    )
}
