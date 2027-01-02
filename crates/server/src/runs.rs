//! The runs of every issue, and what they hand in.

mod ask;
mod assignment;
mod code;
mod columns;
mod conversation;
mod details;
mod hand_in;
mod messages;
mod prompt;
mod results;
mod routes;
mod service;
mod squashing;
mod store;

use api::{runs as wire, times::Timestamp};
use kernel::{
    ids::{IssueId, RunId},
    runs::{Job, Moment, Outcome},
};
use serde::{Deserialize, Serialize};
use sqlx::PgExecutor;
use uuid::Uuid;

use self::store::Extended;
pub(crate) use self::{
    code::{PeopleContract as CodeContract, people_routes as code_routes},
    conversation::{PeopleContract, people_routes},
    details::{About, DetailsError, details},
    prompt::steering,
    results::Said,
    routes::{Contract, NotOpen, Own, OwnInTurn, routes},
    service::{ask, end, renew, save_images, start},
    store::{
        AgentOf, Locked, NewRun, find, found_map, landing_beside, lock, of_issue, of_issues,
        open_in_pods, plans_of_issue, product, texts_of_plan, titles_of_build,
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
    let run = find(db, run).await?;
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
    Renewed { expires_at: FromTo<Timestamp> },
}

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
                from: Timestamp(extension.before),
                to: Timestamp(extension.after),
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
