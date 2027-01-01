use axum::response::Response;
use tower_http::csrf::{CsrfLayer, ProtectionError};

/// A browser adds the cookie of the person also when the page of another website, or of another
/// port of this machine, sends the request. Such a request gets the answer of `refusal`.
pub fn refuse_foreign_pages(
    refusal: fn() -> Response,
) -> CsrfLayer<impl Fn(ProtectionError) -> Response + Clone + Send + Sync + 'static> {
    CsrfLayer::new().with_rejection_response(move |_| refusal())
}
