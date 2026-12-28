use api::issues as wire;
use kernel::{
    actors::{Actor, Caller, CannotAnswer},
    issues::{InvalidTitle, IssueState, Title},
    products::{InvalidProductName, ProductName},
    steps::{self, Blame},
};
use serde::Serialize;
use sqlx::{PgConnection, PgPool};
use thiserror::Error;

use super::{
    Created, Issue,
    saved::{Saved, lock},
    store::{self, NewIssue},
};
use crate::{
    history::{Change, Entry, Fact, changed},
    keys::Key as _,
    pages::Slice,
    products::Product,
    wire::issue_state,
};

#[derive(Debug, Error)]
pub enum DropError {
    #[error("issue {0} does not exist in this product")]
    NotFound(i32),
    #[error(transparent)]
    NotAllowed(#[from] CannotAnswer),
    #[error("somebody has to write why this is not wanted")]
    NoReason,
    #[error("a part of this issue is on main or on its way there, or it is closed")]
    TooLate,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Serialize)]
pub(crate) struct Advanced {
    to: wire::IssueState,
}

impl Fact for Advanced {
    const NAME: &'static str = "issue.advanced";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
pub(crate) struct WentBack {
    to: wire::IssueState,
    /// Whether it counts as a failure of the builder.
    failed: bool,
}

impl Fact for WentBack {
    const NAME: &'static str = "issue.went_back";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Dropped;

impl Fact for Dropped {
    const NAME: &'static str = "issue.dropped";
    const VERSION: i32 = 1;
}

#[derive(Debug, Error)]
pub(super) enum IssueError {
    #[error("issue {0} does not exist")]
    NotFound(i32),
    #[error(transparent)]
    InvalidTitle(#[from] InvalidTitle),
    #[error(transparent)]
    InvalidProduct(#[from] InvalidProductName),
    #[error("a run cannot own an issue")]
    NoOwner,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

pub(super) async fn get(pool: &PgPool, number: i32) -> Result<Issue, IssueError> {
    store::find(pool, number)
        .await?
        .ok_or(IssueError::NotFound(number))
}

pub(super) async fn list(pool: &PgPool, slice: &Slice<i32>) -> Result<Vec<Issue>, IssueError> {
    Ok(store::list(pool, slice).await?)
}

/// Whoever creates an issue owns it, so somebody always answers its questions.
pub(super) async fn create(
    pool: &PgPool,
    caller: Caller,
    product: &str,
    title: &str,
) -> Result<Issue, IssueError> {
    let owner = match caller {
        Caller::Web(person) | Caller::Geo(person) => person,
        Caller::Run(_) => return Err(IssueError::NoOwner),
    };
    let product = ProductName::parse(product)?;
    let title = Title::parse(title)?;

    let mut change = Change::begin(pool).await?;
    let new = NewIssue {
        product: &product,
        title: &title,
        owner,
    };
    let issue = store::insert(change.connection(), &new).await?;
    let created = Created {
        id: issue.id.uuid(),
    };
    change
        .record(entry(caller.into(), &product, issue.number, created))?
        .save()
        .await?;
    Ok(issue)
}

/// Closes an issue that nobody wants any more. Core stops its runs afterwards.
///
/// # Errors
///
/// Returns an error when an agent could have asked for it, or when it is too late.
pub async fn drop(
    pool: &PgPool,
    product: &Product,
    caller: Caller,
    number: i32,
    reason: &str,
) -> Result<(), DropError> {
    caller.answers()?;
    if reason.trim().is_empty() {
        return Err(DropError::NoReason);
    }
    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let saved = lock(db, product, number)
        .await?
        .ok_or(DropError::NotFound(number))?;
    if !steps::can_be_dropped(&saved.issue) {
        return Err(DropError::TooLate);
    }
    changed(store::drop(db, saved.id, reason).await?)?;
    change
        .record(entry(caller.into(), &product.name, number, Dropped))?
        .save()
        .await?;
    Ok(())
}

pub(crate) async fn advance(
    db: &mut PgConnection,
    product: &ProductName,
    saved: &Saved,
    to: IssueState,
) -> sqlx::Result<Entry<Advanced>> {
    changed(store::advance(db, saved.id, saved.issue.state, to).await?)?;
    let fact = Advanced {
        to: issue_state(to),
    };
    Ok(entry(Actor::Core, product, saved.number, fact))
}

/// Begins the next attempt.
pub(crate) async fn go_back(
    db: &mut PgConnection,
    product: &ProductName,
    saved: &Saved,
    to: IssueState,
    blame: Blame,
) -> sqlx::Result<Entry<WentBack>> {
    changed(store::go_back(db, saved.id, saved.issue.state, to, blame).await?)?;
    let fact = WentBack {
        to: issue_state(to),
        failed: blame == Blame::Build,
    };
    Ok(entry(Actor::Core, product, saved.number, fact))
}

fn entry<F>(actor: Actor, product: &ProductName, number: i32, fact: F) -> Entry<F> {
    Entry {
        actor,
        product: product.clone(),
        subject: format!("issue/{number}"),
        fact,
    }
}
