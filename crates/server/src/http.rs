//! What the routes of every subject share.

pub(crate) mod cookies;
mod extractors;
mod failures;
mod hosts;
mod limits;
mod origins;

pub(crate) use self::{
    extractors::{Bearer, Json, Path, Query},
    failures::{Failure, UsualErrors, method_not_allowed, report, unknown_path},
    hosts::{LocalAddress, refuse_foreign_names},
    limits::{OpenRequests, REQUEST_LIMIT, TooManyRequests, finish, limit_time},
    origins::refuse_foreign_pages,
};
