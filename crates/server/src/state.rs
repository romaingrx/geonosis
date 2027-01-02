use std::sync::Arc;

use api::errors::ErrorCode;
use auth::Cookies;
use axum::{extract::FromRequestParts, http::request::Parts};
use kernel::{
    actors::Caller,
    ids::{PersonId, RunId},
};
use sqlx::PgPool;
use thiserror::Error;

use crate::{
    authentication::{SESSION, Sessions, SignIn},
    context::Context,
    conversations::Conversations,
    github::GitHub,
    http::{Bearer, Failure, OpenRequests},
    products::Products,
    reconciler::{OutsideError, ProductPods},
    signals::Signals,
    tokens::{Audience, Tokens},
};

/// What the listener for people keeps as long as it runs.
#[derive(Clone, Debug)]
pub(crate) struct People {
    pub(crate) pool: PgPool,
    pub(crate) sign_in: SignIn,
    pub(crate) github: GitHub,
    pub(crate) conversations: Conversations,
    pub(crate) signals: Signals,
}

#[derive(Debug, Error)]
#[error("sign in first")]
struct NotSignedIn;

impl People {
    async fn person(&self, cookies: &Cookies) -> Result<PersonId, Failure> {
        let found = match &self.sign_in {
            SignIn::Off(person) => Some(*person),
            SignIn::GitHub(_) => match SESSION.token(cookies) {
                Some(token) => Sessions::new(self.pool.clone()).person(&token).await?,
                None => None,
            },
        };
        found.ok_or_else(|| Failure::new(ErrorCode::NotSignedIn, &NotSignedIn))
    }
}

/// What the listener for the pods of runs keeps as long as it runs.
#[derive(Clone, Debug)]
pub(crate) struct Pods {
    pub(crate) pool: PgPool,
    pub(crate) tokens: Arc<dyn Tokens>,
    pub(crate) product_addresses: Arc<dyn ProductPods>,
    pub(crate) products: Products,
    pub(crate) open_requests: OpenRequests,
    pub(crate) github: GitHub,
    pub(crate) conversations: Conversations,
    pub(crate) signals: Signals,
}

#[derive(Debug, Error)]
enum Unproven {
    #[error("this token belongs to no pod of a run")]
    UnknownToken,
    #[error(transparent)]
    Outside(#[from] OutsideError),
}

impl Pods {
    /// The run whose pod holds this token.
    pub(crate) async fn run(&self, token: &str, audience: Audience) -> Result<RunId, Failure> {
        let run = self.tokens.run(token, audience).await;
        Ok(run.map_err(Unproven::from)?.ok_or(Unproven::UnknownToken)?)
    }
}

impl From<Unproven> for Failure {
    fn from(error: Unproven) -> Self {
        let code = match error {
            Unproven::UnknownToken => ErrorCode::UnknownToken,
            Unproven::Outside(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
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
    type Rejection = Failure;

    async fn from_request_parts(parts: &mut Parts, state: &People) -> Result<Self, Failure> {
        let person = state.person(&Cookies::of(&parts.headers)).await?;
        Ok(Self::new(state.pool.clone(), Caller::Web(person)))
    }
}

impl FromRequestParts<Pods> for Context {
    type Rejection = Failure;

    async fn from_request_parts(parts: &mut Parts, state: &Pods) -> Result<Self, Failure> {
        let Bearer(token) = Bearer::from_request_parts(parts, state).await?;
        let run = state.run(&token, Audience::Core).await?;
        Ok(Self::new(state.pool.clone(), Caller::Run(run)))
    }
}
