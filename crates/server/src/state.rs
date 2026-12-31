use std::{convert::Infallible, future, sync::Arc};

use axum::{extract::FromRequestParts, http::request::Parts};
use kernel::{actors::Caller, ids::PersonId};
use sqlx::PgPool;

use crate::{context::Context, tokens::Tokens};

/// What the listener for people keeps as long as it runs.
#[derive(Clone, Debug)]
pub(crate) struct People {
    pub(crate) pool: PgPool,
    /// Until there is a sign-in, everyone who reaches this listener is this person.
    pub(crate) person: PersonId,
}

/// What the listener for the pods of runs keeps as long as it runs.
#[derive(Clone, Debug)]
pub(crate) struct Pods {
    pub(crate) pool: PgPool,
    pub(crate) tokens: Arc<dyn Tokens>,
}

/// A service for this request, as in `Depends(issues): Depends<Issues>`. A listener with
/// services says once how it makes the [`Context`], and learns there who the caller is.
pub(crate) struct Depends<T>(pub(crate) T);

impl<S, T> FromRequestParts<S> for Depends<T>
where
    S: Send + Sync,
    T: From<Context>,
    Context: FromRequestParts<S>,
{
    type Rejection = <Context as FromRequestParts<S>>::Rejection;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let context = Context::from_request_parts(parts, state).await?;
        Ok(Self(T::from(context)))
    }
}

impl FromRequestParts<People> for Context {
    type Rejection = Infallible;

    fn from_request_parts(
        _parts: &mut Parts,
        state: &People,
    ) -> impl Future<Output = Result<Self, Infallible>> {
        future::ready(Ok(Self::new(state.pool.clone(), Caller::Web(state.person))))
    }
}
