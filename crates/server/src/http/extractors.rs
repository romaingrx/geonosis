use std::future;

use api::errors::ErrorCode;
use axum::{
    extract::{self, FromRequest, FromRequestParts, Request},
    http::{header::AUTHORIZATION, request::Parts},
    response::{IntoResponse, Response},
};
use serde::{Serialize, de::DeserializeOwned};
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{Failure, limits::BODY_LIMIT};

#[derive(Debug, Error)]
#[error("the body did not arrive in time")]
struct LateBody(#[source] Elapsed);

/// Like the one of axum, but a wrong or late body gives an [`ErrorBody`](api::errors::ErrorBody).
pub(crate) struct Json<T>(pub(crate) T);

impl<S: Send + Sync, T: DeserializeOwned> FromRequest<S> for Json<T> {
    type Rejection = Failure;

    async fn from_request(request: Request, state: &S) -> Result<Self, Failure> {
        let axum::Json(body) = timeout(BODY_LIMIT, axum::Json::from_request(request, state))
            .await
            .map_err(|late| Failure::new(ErrorCode::InvalidRequest, &LateBody(late)))??;
        Ok(Self(body))
    }
}

impl<T: Serialize> IntoResponse for Json<T> {
    fn into_response(self) -> Response {
        axum::Json(self.0).into_response()
    }
}

#[derive(Debug, Error)]
#[error("send a token as `authorization: Bearer <token>`")]
struct NoToken;

/// The token of the request, which nobody checked yet.
pub(crate) struct Bearer(pub(crate) String);

impl<S: Send + Sync> FromRequestParts<S> for Bearer {
    type Rejection = Failure;

    fn from_request_parts(
        parts: &mut Parts,
        _state: &S,
    ) -> impl Future<Output = Result<Self, Failure>> {
        let token = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|value| value.to_str().ok()?.strip_prefix("Bearer "))
            .filter(|token| !token.is_empty())
            .map(|token| Self(token.to_owned()))
            .ok_or_else(|| Failure::new(ErrorCode::UnknownToken, &NoToken));
        future::ready(token)
    }
}

/// Like the one of axum, but a wrong path gives an [`ErrorBody`](api::errors::ErrorBody).
#[derive(FromRequestParts)]
#[from_request(via(extract::Path), rejection(Failure))]
pub(crate) struct Path<T>(pub(crate) T);

/// Like the one of axum, but a wrong query gives an [`ErrorBody`](api::errors::ErrorBody).
#[derive(FromRequestParts)]
#[from_request(via(extract::Query), rejection(Failure))]
pub(crate) struct Query<T>(pub(crate) T);
