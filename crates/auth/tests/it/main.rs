//! Uses the crate as a server would, with names and addresses that are not those of Geonosis.

#![expect(
    clippy::unwrap_used,
    reason = "clippy.toml allows it in a test, but not in a function that tests share"
)]

mod cookies;
mod github;
mod pages;
mod stand_in;
mod websites;
