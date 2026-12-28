//! The steps of core. Each one is decided and saved in one transaction, so nothing can
//! change in between, and core can stop after any of them.

use std::collections::{BTreeMap, BTreeSet};

use kernel::{
    actors::Actor,
    gates::Main,
    ids::{IssueId, RunId},
    repos::Commits,
    runs::Moment,
    steps::{Seen, Step, World, next_step},
};
use sqlx::{PgConnection, PgPool};
use thiserror::Error;

use crate::{
    decisions,
    history::{Change, Recorded},
    issues,
    products::Product,
    runs::{self, NewRun},
};

/// What core saw outside, before the step.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Sight {
    pub now: Moment,
    /// The newest commit of each main branch.
    pub main: Commits,
    /// A run in a pod ends well only through its result, never here.
    pub seen: BTreeMap<RunId, Seen>,
}

#[derive(Debug, Error)]
pub enum StepError {
    #[error("issue {0} does not exist in this product")]
    NotFound(i32),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// Takes the next step of an issue and returns it. Everything but [`Step::Launch`] and
/// [`Step::Remove`] is done then. The caller does those two outside, and they come out
/// again until `sight` shows that they happened.
///
/// A new run has to end `limit` seconds from now.
///
/// # Errors
///
/// Returns an error when the issue does not exist or the database fails. Then nothing is
/// written, and the same step comes out again.
pub async fn take(
    pool: &PgPool,
    product: &Product,
    number: i32,
    sight: Sight,
    limit: u64,
) -> Result<Step, StepError> {
    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let saved = issues::lock(db, product, number)
        .await?
        .ok_or(StepError::NotFound(number))?;
    let world = World {
        now: sight.now,
        main: see_landings(db, saved.id, sight.main).await?,
        seen: sight.seen,
    };
    let step = next_step(&saved.issue, &world);

    let name = &product.name;
    let recorded = match &step {
        Step::Wait | Step::Launch(_) | Step::Remove(_) => return Ok(step),
        Step::Start(job) => {
            let new = NewRun {
                product: name,
                issue: saved.id,
                attempt: saved.issue.attempt,
                job,
                place: job.place(),
                expires_at: Moment(world.now.0.saturating_add(limit)),
            };
            // Another issue began to land in this repo a moment ago.
            let Some((_, asked)) = runs::ask(db, Actor::Core, &new).await? else {
                return Ok(Step::Wait);
            };
            change.record(asked)?
        }
        Step::MarkStarted(run) => {
            let started = runs::start(db, Actor::Core, name, *run).await?;
            change.record(started)?
        }
        Step::End(run, outcome) => {
            let ended = runs::end(db, Actor::Core, name, *run, outcome, None).await?;
            change.record(ended)?
        }
        Step::Ask(question) => {
            let mut asked = decisions::ask(db, name, &saved, question)
                .await?
                .into_iter();
            let Some(first) = asked.next() else {
                return Ok(step);
            };
            asked.try_fold(change.record(first)?, Recorded::and)?
        }
        Step::Advance(to) => {
            let advanced = issues::advance(db, name, &saved, *to).await?;
            change.record(advanced)?
        }
        Step::Back { to, blame } => {
            let went = issues::go_back(db, name, &saved, *to, *blame).await?;
            change.record(went)?
        }
    };
    recorded.save().await?;
    Ok(step)
}

/// Postgres knows which issue is landing, and the code host knows where main is.
pub(crate) async fn see_landings(
    db: &mut PgConnection,
    issue: IssueId,
    commits: Commits,
) -> sqlx::Result<Main> {
    let busy: BTreeSet<_> = runs::landing_beside(db, issue).await?.into_iter().collect();
    Ok(Main { commits, busy })
}
