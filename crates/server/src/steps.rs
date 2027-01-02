//! The steps of core. Each one is decided and saved in one transaction, so nothing can
//! change in between, and core can stop after any of them.

use std::collections::{BTreeMap, BTreeSet};

use kernel::{
    gates::Main,
    ids::{IssueId, RunId},
    issues::IssueState,
    repos::Commits,
    runs::{Moment, Place, Start},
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
    runs::{self, AgentOf, NewRun, Said},
};

/// What core saw outside, before the step.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Sight {
    pub now: Moment,
    /// The newest commit of each main branch.
    pub main: Commits,
    /// A run in a pod ends well only through its result, never here.
    pub seen: BTreeMap<RunId, Seen>,
    /// What the code host said about the end of a run.
    pub summaries: BTreeMap<RunId, String>,
    /// Whether one more run may work in a pod.
    pub has_room: bool,
}

#[derive(Debug, Error)]
pub enum StepError {
    #[error("issue {0} does not exist in this product")]
    NotFound(IssueNumber),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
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
) -> Result<Step, StepError> {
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
    // The time of a run begins when it is saved, so it is not saved before it can work.
    if let Step::Start(job) = &step
        && job.place() == Place::Pod
        && !sight.has_room
    {
        return Ok(Step::Wait);
    }
    Ok(save(change, product, &saved, step, &world, &sight.summaries).await?)
}

/// None while the code host does not answer for one of the repos, or nobody knows the one
/// with the hidden checks.
fn main_of(product: &Product, start: Start<'_>, main: &Commits) -> Option<Commits> {
    let checks = match start {
        Start::Main => None,
        Start::MainAndChecks => Some(product.checks_repo()?),
        Start::At(_) | Start::BaseOf(_) | Start::Nothing => return Some(Commits::new()),
    };
    let repos = product.repos.iter().chain(checks);
    repos
        .map(|repo| Some((repo.clone(), main.get(repo)?.clone())))
        .collect()
}

/// Returns [`Step::Wait`] when the step turns out to have nothing to save.
async fn save(
    mut change: Change<Core>,
    product: &Product,
    saved: &Saved,
    step: Step,
    world: &World,
    summaries: &BTreeMap<RunId, String>,
) -> sqlx::Result<Step> {
    let db = change.connection();
    let recorded = match &step {
        Step::Wait | Step::Launch(_) | Step::Remove(_) => return Ok(step),
        Step::Start(job) => {
            let Some(main) = main_of(product, job.start(), &world.main.commits) else {
                return Ok(Step::Wait);
            };
            let facts = job.facts();
            let setup = match facts.role {
                Some(role) => Some((saved.setup(&mut *db).await?, role)),
                None => None,
            };
            let agent = match &setup {
                Some((setup, role)) => {
                    let named = setup.content.agents.of(*role);
                    Some(AgentOf {
                        setup: setup.number,
                        agent: &named.ok_or(sqlx::Error::RowNotFound)?.agent,
                    })
                }
                None => None,
            };
            let new = NewRun {
                job,
                place: job.place(),
                agent,
                expires_at: world.now.plus(facts.time_limit),
                main,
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
            let summary = summaries.get(run).map(|summary| Said::Seen(summary));
            let ended = runs::end(db, &product.name, *run, outcome, summary).await?;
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
            let setbacks = match to {
                IssueState::Build => saved.set_back()?,
                IssueState::Plan | IssueState::Prove | IssueState::Ship | IssueState::Closed => {
                    Vec::new()
                }
            };
            setbacks
                .into_iter()
                .fold(change.record(went), Recorded::and)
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
