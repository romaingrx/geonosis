use api::errors::ErrorCode;
use axum::response::{IntoResponse as _, Response};
use thiserror::Error;

use super::Failure;

#[derive(Debug, Error)]
#[error("a page of another website sent this")]
struct ForeignPage;

pub(crate) fn foreign_page() -> Response {
    Failure::new(ErrorCode::InvalidRequest, &ForeignPage).into_response()
}
