use api::runs::{HandIn, RunResult};
use kernel::{
    actors::{Actor, Caller},
    ids::{IssueId, PersonId, RunId},
    products::ProductName,
    runs::{Cause, Job, Moment, NotAccepted, Outcome, Output},
};
use serde::Serialize;
use sqlx::{PgConnection, PgPool};
use thiserror::Error;
use uuid::Uuid;

use super::{
    columns::{CauseColumn, JobColumn, OutcomeColumn},
    results::{self, InvalidResult, Unfit},
    store::{self, Context, NewRun},
};
use crate::{
    history::{Change, Entry, Fact, changed},
    issues::{InvalidPlan, Plan},
    keys::Key as _,
    products::Product,
};

#[derive(Debug, Error)]
pub enum HandInError {
    #[error("this run does not exist")]
    NotFound,
    #[error(transparent)]
    NotAccepted(#[from] NotAccepted),
    #[error(transparent)]
    InvalidResult(#[from] InvalidResult),
    #[error(transparent)]
    InvalidPlan(#[from] InvalidPlan),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Serialize)]
pub(crate) struct Asked {
    issue: Uuid,
    job: JobColumn,
}

impl Fact for Asked {
    const NAME: &'static str = "run.asked";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
pub(crate) struct Started;

impl Fact for Started {
    const NAME: &'static str = "run.started";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
pub(crate) struct Ended {
    outcome: OutcomeColumn,
    cause: Option<CauseColumn>,
}

impl Fact for Ended {
    const NAME: &'static str = "run.ended";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
pub(crate) struct Renewed;

impl Fact for Renewed {
    const NAME: &'static str = "run.renewed";
    const VERSION: i32 = 1;
}

/// Saves a result with everything that it changes. The same result can come twice, when
/// the first answer got lost.
///
/// # Errors
///
/// Returns an error when the caller may not hand in this result now, or when the result
/// does not fit the run. Then nothing is written.
pub async fn hand_in(
    pool: &PgPool,
    product: &Product,
    caller: Caller,
    run: RunId,
    handed_in: &HandIn,
    now: Moment,
) -> Result<(), HandInError> {
    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let context = store::lock(db, run)
        .await?
        .filter(|context| context.product == product.name.as_str())
        .ok_or(HandInError::NotFound)?;
    let saved = store::find(&mut *db, run)
        .await?
        .ok_or(HandInError::NotFound)?;

    // Every run can break, so this asks only if the caller may hand in something.
    match saved.hand_in(caller, now, &Outcome::Broken(Cause::Unusable)) {
        Err(NotAccepted::Ended) if context.holds(handed_in) => return Ok(()),
        allowed => allowed?,
    }
    results::check_details(handed_in)?;
    let issue = context.issue.map(IssueId::from);
    let written = match (&saved.job, issue) {
        (Job::TryChecks { checks } | Job::Check { checks, .. }, Some(issue)) => {
            Some(store::written(db, issue, checks).await?)
        }
        _ => None,
    };
    let outcome = results::outcome(&saved.job, &handed_in.result, written.as_ref())?;
    saved.accept(&outcome)?;
    if let Outcome::Passed(Output::Checks(commit)) = &outcome
        && store::is_written(&mut *db, run, commit).await?
    {
        return Err(InvalidResult::SameChecks.into());
    }

    if let (
        RunResult::Planned {
            goal,
            covers,
            repos,
            map_change,
            blocked_by,
        },
        Some(issue),
    ) = (&handed_in.result, issue)
    {
        let plan = Plan {
            goal: *goal,
            covers,
            repos,
            map_change,
            blocked_by,
        };
        plan.save(db, product, issue).await?;
    }
    let entry = end(
        db,
        caller.into(),
        &product.name,
        run,
        &outcome,
        Some(handed_in),
    )
    .await?;
    change.record(entry)?.save().await?;
    Ok(())
}

impl From<Unfit> for HandInError {
    fn from(unfit: Unfit) -> Self {
        match unfit {
            Unfit::WrongKind(error) => error.into(),
            Unfit::Invalid(error) => error.into(),
        }
    }
}

impl Context {
    fn holds(&self, handed_in: &HandIn) -> bool {
        self.summary.as_ref() == Some(&handed_in.summary)
            && self.report.as_ref().map(|report| &report.0) == Some(&handed_in.result)
    }
}

/// None when another open run is in the way.
pub(crate) async fn ask(
    db: &mut PgConnection,
    actor: Actor,
    new: &NewRun<'_>,
) -> sqlx::Result<Option<(RunId, Entry<Asked>)>> {
    let id = store::insert(db, new).await?;
    let fact = Asked {
        issue: new.issue.uuid(),
        job: new.job.into(),
    };
    Ok(id.map(|id| (id, entry(actor, new.product, id, fact))))
}

pub(crate) async fn start(
    db: &mut PgConnection,
    actor: Actor,
    product: &ProductName,
    run: RunId,
) -> sqlx::Result<Entry<Started>> {
    changed(store::start(db, run).await?)?;
    Ok(entry(actor, product, run, Started))
}

pub(crate) async fn end(
    db: &mut PgConnection,
    actor: Actor,
    product: &ProductName,
    run: RunId,
    outcome: &Outcome,
    handed_in: Option<&HandIn>,
) -> sqlx::Result<Entry<Ended>> {
    changed(store::end(db, run, outcome, handed_in).await?)?;
    let cause = if let Outcome::Broken(cause) = outcome {
        Some(cause.into())
    } else {
        None
    };
    let fact = Ended {
        outcome: outcome.into(),
        cause,
    };
    Ok(entry(actor, product, run, fact))
}

/// None when this person does not hold the run any more.
pub(crate) async fn renew(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
    person: PersonId,
    now: Moment,
    until: Moment,
) -> sqlx::Result<Option<Entry<Renewed>>> {
    // Core locks the issue too before it ends a run whose time is over.
    let context = store::lock(db, run).await?;
    if context.is_none_or(|context| context.product != product.as_str()) {
        return Ok(None);
    }
    let is_renewed = store::renew(db, run, person, now, until).await?;
    Ok(is_renewed.then(|| entry(Actor::Geo(person), product, run, Renewed)))
}

fn entry<F>(actor: Actor, product: &ProductName, run: RunId, fact: F) -> Entry<F> {
    Entry {
        actor,
        product: product.clone(),
        subject: format!("run/{}", run.uuid()),
        fact,
    }
}
