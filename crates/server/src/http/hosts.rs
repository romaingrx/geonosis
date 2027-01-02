use std::{
    future,
    net::{IpAddr, Ipv4Addr},
};

use api::errors::ErrorCode;
use auth::Url;
use axum::{
    extract::{FromRequestParts, Request},
    http::{HeaderValue, header::HOST, request::Parts, uri::Authority},
    middleware::Next,
    response::Response,
};
use thiserror::Error;

use super::Failure;
use crate::address::SCHEME;

#[derive(Debug, Error)]
#[error("open this at `localhost` or at an IP address, not at another name")]
struct ForeignName;

/// A website can point its own name at this machine, and a browser then lets it read and
/// write here. It cannot do that with `localhost` or with an address.
pub(crate) async fn refuse_foreign_names(
    request: Request,
    next: Next,
) -> Result<Response, Failure> {
    let is_ours = request.uri().authority().is_none_or(is_local)
        && request.headers().get_all(HOST).iter().all(names_local);
    if is_ours {
        Ok(next.run(request).await)
    } else {
        Err(Failure::new(ErrorCode::InvalidRequest, &ForeignName))
    }
}

/// Where the browser reached Geonosis, after [`refuse_foreign_names`].
pub(crate) struct LocalAddress(Url);

impl LocalAddress {
    pub(crate) fn url(&self, path: &str) -> Url {
        let mut url = self.0.clone();
        url.set_path(path);
        url
    }

    /// The same place at `127.0.0.1`, when the browser used `localhost`.
    pub(crate) fn at_number(&self) -> Option<Self> {
        let mut url = self.0.clone();
        let is_name = url.host_str() == Some("localhost");
        (is_name && url.set_ip_host(Ipv4Addr::LOCALHOST.into()).is_ok()).then_some(Self(url))
    }
}

impl<S: Sync> FromRequestParts<S> for LocalAddress {
    type Rejection = Failure;

    fn from_request_parts(
        parts: &mut Parts,
        _state: &S,
    ) -> impl Future<Output = Result<Self, Failure>> {
        let host = parts.headers.get(HOST).and_then(|host| host.to_str().ok());
        let url = host.and_then(|host| Url::parse(&format!("{}://{host}", SCHEME.as_str())).ok());
        future::ready(
            url.map(Self)
                .ok_or_else(|| Failure::new(ErrorCode::InvalidRequest, &ForeignName)),
        )
    }
}

fn names_local(host: &HeaderValue) -> bool {
    Authority::try_from(host.as_bytes()).is_ok_and(|authority| is_local(&authority))
}

fn is_local(authority: &Authority) -> bool {
    let host = authority.host();
    let address = host
        .strip_prefix('[')
        .and_then(|rest| rest.strip_suffix(']'))
        .unwrap_or(host);
    host.eq_ignore_ascii_case("localhost") || address.parse::<IpAddr>().is_ok()
}
