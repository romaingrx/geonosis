//! The life of a run, inside the change of core or of a claim.

use kernel::{
    ids::{PersonId, RunId},
    products::ProductName,
    runs::{Moment, Outcome},
};
use sqlx::PgConnection;

use super::{
    Asked, Ended, Renewed, Started,
    results::HandedIn,
    store::{self, NewRun},
};
use crate::{
    history::{Entry, Subject, changed},
    issues::Saved,
    keys::Key as _,
};

/// None when another open run is in the way.
pub(crate) async fn ask(
    db: &mut PgConnection,
    about: &Saved,
    new: &NewRun<'_>,
) -> sqlx::Result<Option<(RunId, Entry)>> {
    let Some(run) = store::insert(db, about, new).await? else {
        return Ok(None);
    };
    let asked = Asked {
        issue: about.id.uuid(),
        job: new.job.into(),
    };
    let entry = Entry::new(&about.product, Subject::Run(run), &asked)?;
    Ok(Some((run, entry)))
}

pub(crate) async fn start(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
) -> sqlx::Result<Entry> {
    changed(store::start(db, run).await?)?;
    Entry::new(product, Subject::Run(run), &Started)
}

pub(crate) async fn end(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
    outcome: &Outcome,
    handed_in: Option<&HandedIn>,
) -> sqlx::Result<Entry> {
    changed(store::end(db, run, outcome, handed_in).await?)?;
    let cause = if let Outcome::Broken(cause) = outcome {
        Some(cause.into())
    } else {
        None
    };
    let ended = Ended {
        outcome: outcome.into(),
        cause,
    };
    Entry::new(product, Subject::Run(run), &ended)
}

/// None when this person does not hold the run any more.
pub(crate) async fn renew(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
    person: PersonId,
    now: Moment,
    until: Moment,
) -> sqlx::Result<Option<Entry>> {
    // Core locks the issue too before it ends a run whose time is over.
    if store::lock(db, product, run).await?.is_none() {
        return Ok(None);
    }
    if !store::renew(db, run, person, now, until).await? {
        return Ok(None);
    }
    Entry::new(product, Subject::Run(run), &Renewed).map(Some)
}
