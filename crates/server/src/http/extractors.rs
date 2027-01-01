use std::future;

use api::errors::ErrorCode;
use axum::{
    body::{Body, Bytes},
    extract::{self, FromRequest, FromRequestParts, Request, rejection::JsonRejection},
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

#[derive(Debug, Error)]
#[error("a text cannot hold the character U+0000")]
struct Nul;

/// Like the one of axum, but a wrong or late body gives an [`ErrorBody`](api::errors::ErrorBody).
pub(crate) struct Json<T>(pub(crate) T);

impl<S: Send + Sync, T: DeserializeOwned> FromRequest<S> for Json<T> {
    type Rejection = Failure;

    async fn from_request(request: Request, state: &S) -> Result<Self, Failure> {
        let (parts, stream) = request.into_parts();
        let unread = Request::from_parts(parts.clone(), stream);
        let bytes = timeout(BODY_LIMIT, Bytes::from_request(unread, state))
            .await
            .map_err(|late| Failure::new(ErrorCode::InvalidRequest, &LateBody(late)))?
            .map_err(JsonRejection::from)?;
        let read = Request::from_parts(parts, Body::from(bytes.clone()));
        let axum::Json(body) = axum::Json::from_request(read, state).await?;
        if has_nul(&bytes) {
            return Err(Failure::new(ErrorCode::InvalidRequest, &Nul));
        }
        Ok(Self(body))
    }
}

/// Postgres cannot save this character. In valid JSON it is always written as an escape.
fn has_nul(json: &[u8]) -> bool {
    String::from_utf8_lossy(json)
        .split(r"\\")
        .any(|part| part.contains(r"\u0000"))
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
