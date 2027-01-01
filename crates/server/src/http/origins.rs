use api::errors::ErrorCode;
use axum::response::{IntoResponse as _, Response};
use thiserror::Error;
use tower_http::csrf::{CsrfLayer, ProtectionError};

use super::Failure;

#[derive(Debug, Error)]
#[error("a page of another website sent this")]
struct ForeignPage;

/// A browser adds the cookie of the person also when the page of another website, or of another
/// port of this machine, sends the request.
pub(crate) fn refuse_foreign_pages() -> CsrfLayer<fn(ProtectionError) -> Response> {
    CsrfLayer::new().with_rejection_response(|_| {
        Failure::new(ErrorCode::InvalidRequest, &ForeignPage).into_response()
    })
}
