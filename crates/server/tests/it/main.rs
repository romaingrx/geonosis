#![expect(
    clippy::unwrap_used,
    reason = "clippy.toml allows it in a test, but not in a function that tests share"
)]

mod app;
mod assignment;
mod atif;
mod authentication;
mod authorization;
mod built_from;
mod change;
mod check;
mod claims;
mod client;
mod code;
mod columns;
mod comments;
mod comments_on_words;
mod contract;
mod conversations;
mod database;
mod decisions;
mod descriptions;
mod documents;
mod feed;
mod gateway;
mod git;
mod git_host;
mod github;
mod goals;
mod history;
mod issues;
mod kubernetes;
mod limits;
mod listeners;
mod live_code;
mod maps;
mod messages;
mod open_decisions;
mod openapi;
mod origins;
mod outside;
mod people;
mod program;
mod questions;
mod reconciler;
mod records;
mod runs;
mod saved_maps;
mod settings;
mod setups;
mod signals;
mod steps;
mod tokens;
mod trial;
mod work;
