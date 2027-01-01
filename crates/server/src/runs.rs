//! The runs of every issue, and what they hand in.

mod ask;
mod assignment;
mod columns;
mod details;
mod hand_in;
mod messages;
mod prompt;
mod results;
mod routes;
mod service;
mod squashing;
mod store;

use api::runs as wire;
use kernel::{
    ids::{IssueId, RunId},
    runs::{Job, Moment, Outcome},
};
use serde::{Deserialize, Serialize};
use sqlx::PgExecutor;
use time::{OffsetDateTime, serde::rfc3339};
use uuid::Uuid;

use self::store::Extended;
pub(crate) use self::{
    details::{About, details},
    results::Said,
    routes::{Contract, NotOpen, Own, routes},
    service::{ask, end, renew, save_images, start},
    store::{
        NewRun, found_map, landing_beside, lock, of_issue, open_in_pods, plans_of_issue,
        titles_of_build,
    },
};
pub use self::{
    hand_in::{HandInError, Runs},
    results::{HandedIn, InvalidHandIn, InvalidResult},
};
pub use crate::wire::InvalidCommits;
use crate::{
    history::{FromTo, Message, Subject},
    keys::Key as _,
    wire::{run_job, run_outcome},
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

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum RunFact {
    #[serde(rename = "run.asked")]
    Asked { issue: Uuid, job: wire::Job },
    #[serde(rename = "run.started")]
    Started,
    #[serde(rename = "run.ended")]
    Ended {
        outcome: wire::Outcome,
        cause: Option<wire::Cause>,
    },
    #[serde(rename = "run.renewed")]
    Renewed { expires_at: FromTo<Time> },
}

/// A time that the history keeps as text.
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(transparent)]
pub struct Time(#[serde(with = "rfc3339")] pub(crate) OffsetDateTime);

impl RunFact {
    fn asked(issue: IssueId, job: &Job) -> Self {
        Self::Asked {
            issue: issue.uuid(),
            job: run_job(job),
        }
    }

    const fn ended(outcome: &Outcome) -> Self {
        let (outcome, cause) = run_outcome(outcome);
        Self::Ended { outcome, cause }
    }

    const fn renewed(extension: &Extended) -> Self {
        Self::Renewed {
            expires_at: FromTo {
                from: Time(extension.before),
                to: Time(extension.after),
            },
        }
    }
}

impl Subject for RunId {
    type Fact = RunFact;

    const KIND: &'static str = "run";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.uuid().to_string()
    }

    fn told(fact: &RunFact) -> Option<Message> {
        match fact {
            RunFact::Asked { .. }
            | RunFact::Started
            | RunFact::Ended { .. }
            | RunFact::Renewed { .. } => None,
        }
    }
}
