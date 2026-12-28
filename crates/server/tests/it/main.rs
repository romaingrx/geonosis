#![expect(
    clippy::unwrap_used,
    reason = "clippy.toml allows it in a test, but not in a function that tests share"
)]

mod database;
mod issues;
mod openapi;
