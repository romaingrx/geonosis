use std::{convert::Infallible, future};

use axum::{
    extract::{FromRef, FromRequestParts},
    http::request::Parts,
};
use kernel::{actors::Caller, ids::PersonId};
use sqlx::PgPool;

/// What the routes for people can use.
#[derive(Clone, Debug)]
pub(crate) struct People {
    pub(crate) pool: PgPool,
    /// Until there is a sign-in, everyone who reaches this listener is this person.
    pub(crate) person: PersonId,
}

/// Who sent the request.
pub(crate) struct SignedIn(pub(crate) Caller);

impl FromRef<People> for PgPool {
    fn from_ref(input: &People) -> Self {
        input.pool.clone()
    }
}

impl FromRequestParts<People> for SignedIn {
    type Rejection = Infallible;

    fn from_request_parts(
        _parts: &mut Parts,
        state: &People,
    ) -> impl Future<Output = Result<Self, Infallible>> {
        future::ready(Ok(Self(Caller::Web(state.person))))
    }
}
