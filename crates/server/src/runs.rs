//! The runs of every issue, and what they hand in.

mod columns;
mod results;
mod service;
mod store;

use kernel::{ids::RunId, runs::Moment};
use sqlx::PgExecutor;

pub use self::{
    results::InvalidResult,
    service::{HandInError, hand_in},
};
pub(crate) use self::{
    service::{ask, end, renew, start},
    store::{NewRun, landing_beside, of_issue},
};
pub use crate::wire::InvalidCommits;

/// Whether this run may still act: it has not ended and its time is not over. A run that
/// does not exist may not.
///
/// # Errors
///
/// Returns an error when the database fails.
pub async fn is_current(db: impl PgExecutor<'_>, run: RunId, now: Moment) -> sqlx::Result<bool> {
    let run = store::find(db, run).await?;
    Ok(run.is_some_and(|run| run.is_open() && run.expires_at > now))
}
