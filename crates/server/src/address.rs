//! How a browser reaches this server.

use auth::Scheme;

/// Everything that is no page is below it.
pub(crate) const API: &str = "/api";

/// Over `Http`, Safari refuses a cookie that is `Secure`.
pub(crate) const SCHEME: Scheme = Scheme::Http;
