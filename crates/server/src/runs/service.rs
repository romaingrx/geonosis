//! The life of a run, inside the change of core or of a claim.

use kernel::{
    ids::{AppId, PersonId, RunId},
    products::ProductName,
    runs::{Moment, Outcome, Place},
};
use sqlx::{PgConnection, PgPool};

use super::{
    RunFact,
    results::Said,
    store::{self, NewRun, Texts, Worker},
};
use crate::{
    history::{Entry, changed},
    issues::{self, Saved},
};

/// None when another open run is in the way.
pub(crate) async fn ask(
    db: &mut PgConnection,
    about: &Saved,
    new: &NewRun<'_>,
) -> sqlx::Result<Option<(RunId, Entry)>> {
    let texts = match new.job.facts().role {
        Some(role) => Texts {
            description: if role.reads_description() {
                Some(issues::description(&mut *db, about.id).await?.number)
            } else {
                None
            },
            goal: about.goal.as_ref().map(|goal| (goal.id, goal.edit)),
        },
        None => Texts::default(),
    };
    let worker = worker(about, new);
    let Some(run) = store::insert(db, about, new, &worker, texts).await? else {
        return Ok(None);
    };
    let asked = RunFact::asked(about.id, new.job);
    let entry = Entry::new(&about.product, run, &asked)?;
    Ok(Some((run, entry)))
}

fn worker(about: &Saved, new: &NewRun<'_>) -> Worker {
    match new.place {
        Place::Local(person) => Worker {
            app: AppId::GEO,
            person,
        },
        Place::Pod | Place::Core => Worker {
            app: match new.job.facts().role {
                Some(_) => AppId::FACTORY,
                None => AppId::CORE,
            },
            person: about.issue.owner,
        },
    }
}

pub(crate) async fn start(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
) -> sqlx::Result<Entry> {
    changed(store::start(db, run).await?)?;
    Entry::new(product, run, &RunFact::Started)
}

/// Leaves no history, because nobody chose these images here.
pub(crate) async fn save_images(
    pool: &PgPool,
    images: impl Iterator<Item = (RunId, String)>,
) -> sqlx::Result<()> {
    store::save_images(pool, images).await
}

pub(crate) async fn end(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
    outcome: &Outcome,
    words: Option<Said<'_>>,
) -> sqlx::Result<Entry> {
    changed(store::end(db, run, outcome, words).await?)?;
    Entry::new(product, run, &RunFact::ended(outcome))
}

/// None when this person does not hold the run any more. Lock it first, because core does
/// that too before it ends a run whose time is over.
pub(crate) async fn renew(
    db: &mut PgConnection,
    product: &ProductName,
    run: RunId,
    person: PersonId,
    now: Moment,
    until: Moment,
) -> sqlx::Result<Option<Entry>> {
    store::renew(db, run, person, now, until)
        .await?
        .map(|extension| Entry::new(product, run, &RunFact::renewed(&extension)))
        .transpose()
}
