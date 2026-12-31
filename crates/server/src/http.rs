//! What the routes of every subject share.

mod extractors;
mod failures;
mod limits;

pub(crate) use self::{
    extractors::{Bearer, Json, Path, Query},
    failures::{Failure, UsualErrors, method_not_allowed, unknown_path},
    limits::{REQUEST_LIMIT, limit_time},
};
