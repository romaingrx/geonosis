//! Runs the product in one pod, and lets the hidden checks in another pod use it like a program
//! on their own machine.

pub(crate) mod capture;
mod client;
mod code;
pub(crate) mod folder;
mod notes;
mod program;
mod server;
mod stand_in;

use std::time::Duration;

pub use self::{
    client::{ProductError, ProductPod},
    notes::{NoAnswer, NotesError, unanswered},
    server::{Settings, serve, until_closed},
    stand_in::{StandIn, call},
};

pub const BUILD_LIMIT: Duration = Duration::from_mins(20);
pub const QUESTION_LIMIT: Duration = Duration::from_mins(1);

/// The bytes of one question or one answer.
const SIZE_LIMIT: usize = 16 << 20;
/// JSON needs up to four characters for a byte.
const MESSAGE_LIMIT: usize = 5 * SIZE_LIMIT;
/// The whole history of a repo.
const BUNDLE_LIMIT: usize = 256 << 20;

/// Holds the commit in a bundle, because git makes none for a bare hash.
const SENT: &str = "refs/geonosis/sent";

/// Reading so many bytes shows that there is more than the limit.
fn one_more(limit: usize) -> u64 {
    u64::try_from(limit).map_or(u64::MAX, |limit| limit.saturating_add(1))
}
