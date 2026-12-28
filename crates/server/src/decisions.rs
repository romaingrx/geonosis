//! What people are asked, and what they answered.

mod service;
mod store;

pub use self::service::{DecisionError, answer, pause};
pub(crate) use self::{
    service::ask,
    store::{answers, is_paused},
};
