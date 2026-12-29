//! The steps of core. Each one is decided and saved in one transaction, so nothing can
//! change in between, and core can stop after any of them.

use std::collections::{BTreeMap, BTreeSet};

use kernel::{
    gates::Main,
    ids::{IssueId, RunId},
    issues::Issue,
    repos::Commits,
    runs::Moment,
    steps::{Seen, Step, World, next_step},
};
use sqlx::{PgConnection, PgPool};
use thiserror::Error;

use crate::{
    decisions,
    history::{Change, Core, Recorded},
    issues::{self, Saved},
    numbers::IssueNumber,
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
    NotFound(IssueNumber),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// A step that core took.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Taken {
    pub step: Step,
    /// As it was when core decided.
    pub issue: Issue,
}

/// Takes the next step of an issue and returns it. Everything but [`Step::Launch`] and
/// [`Step::Remove`] is done then. The caller does those two outside, and they come out
/// again until `sight` shows that they happened.
///
/// # Errors
///
/// Returns an error when the issue does not exist or the database fails. Then nothing is
/// written, and the same step comes out again.
pub async fn take(
    pool: &PgPool,
    product: &Product,
    number: IssueNumber,
    sight: Sight,
) -> Result<Taken, StepError> {
    let mut change = Change::by_core(pool).await?;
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
    let step = save(change, product, &saved, step, world.now).await?;
    Ok(Taken {
        step,
        issue: saved.issue,
    })
}

/// Returns [`Step::Wait`] when the step turns out to have nothing to save.
async fn save(
    mut change: Change<Core>,
    product: &Product,
    saved: &Saved,
    step: Step,
    now: Moment,
) -> sqlx::Result<Step> {
    let db = change.connection();
    let recorded = match &step {
        Step::Wait | Step::Launch(_) | Step::Remove(_) => return Ok(step),
        Step::Start(job) => {
            let new = NewRun {
                job,
                place: job.place(),
                expires_at: now.plus(job.facts().time_limit),
            };
            // Another issue began to land in this repo a moment ago.
            let Some((_, asked)) = runs::ask(db, saved, &new).await? else {
                return Ok(Step::Wait);
            };
            change.record(asked)
        }
        Step::MarkStarted(run) => {
            let started = runs::start(db, &product.name, *run).await?;
            change.record(started)
        }
        Step::End(run, outcome) => {
            let ended = runs::end(db, &product.name, *run, outcome, None).await?;
            change.record(ended)
        }
        Step::Ask(question) => {
            let mut asked = decisions::ask(db, saved, question).await?.into_iter();
            // Everybody was asked before.
            let Some(first) = asked.next() else {
                return Ok(Step::Wait);
            };
            asked.fold(change.record(first), Recorded::and)
        }
        Step::GiveTo(person) => {
            let reassigned = saved.give_to(db, *person).await?;
            let asked = decisions::reassign(db, saved, *person).await?;
            asked
                .into_iter()
                .fold(change.record(reassigned), Recorded::and)
        }
        Step::Advance(to) => {
            let advanced = saved.advance(db, *to).await?;
            change.record(advanced)
        }
        Step::Back { to, blame } => {
            let went = saved.go_back(db, *to, *blame).await?;
            change.record(went)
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
