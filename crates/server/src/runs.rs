//! The runs of every issue, and what they hand in.

mod columns;
mod hand_in;
mod results;
mod service;
mod store;

use kernel::{
    ids::{IssueId, RunId},
    runs::{Job, Moment, Outcome},
};
use serde::Serialize;
use sqlx::PgExecutor;
use uuid::Uuid;

use self::{
    columns::{CauseColumn, JobColumn, OutcomeColumn},
    store::Extended,
};
pub use self::{
    hand_in::{HandInError, Runs},
    results::{HandedIn, InvalidHandIn, InvalidResult},
};
pub(crate) use self::{
    service::{ask, end, renew, start},
    store::{NewRun, landing_beside, lock, of_issue},
};
pub use crate::wire::InvalidCommits;
use crate::{
    history::{Fact, FromTo},
    keys::Key as _,
    moments::rfc3339,
};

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

#[derive(Serialize)]
struct Asked {
    issue: Uuid,
    job: JobColumn,
}

impl Asked {
    fn new(issue: IssueId, job: &Job) -> Self {
        Self {
            issue: issue.uuid(),
            job: job.into(),
        }
    }
}

impl Fact for Asked {
    const NAME: &'static str = "run.asked";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Started;

impl Fact for Started {
    const NAME: &'static str = "run.started";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Ended {
    outcome: OutcomeColumn,
    cause: Option<CauseColumn>,
}

impl Ended {
    fn new(outcome: &Outcome) -> Self {
        Self {
            outcome: outcome.into(),
            cause: CauseColumn::of(outcome),
        }
    }
}

impl Fact for Ended {
    const NAME: &'static str = "run.ended";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Renewed {
    expires_at: FromTo<String>,
}

impl Renewed {
    fn new(extension: &Extended) -> sqlx::Result<Self> {
        Ok(Self {
            expires_at: FromTo {
                from: rfc3339(extension.before)?,
                to: rfc3339(extension.after)?,
            },
        })
    }
}

impl Fact for Renewed {
    const NAME: &'static str = "run.renewed";
    const VERSION: i32 = 1;
}
