use std::net::IpAddr;

use api::errors::ErrorCode;
use axum::{
    extract::Request,
    http::{HeaderValue, header::HOST, uri::Authority},
    middleware::Next,
    response::Response,
};
use thiserror::Error;

use super::Failure;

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
