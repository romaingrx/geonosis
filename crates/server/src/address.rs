//! How a browser reaches this server.

use auth::Scheme;

/// Everything that is no page is below it.
pub(crate) const API: &str = "/api";

/// Browsers reach it on the same machine, so nothing encrypts it.
pub(crate) const SCHEME: Scheme = Scheme::Http;
