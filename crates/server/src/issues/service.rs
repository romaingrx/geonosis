use kernel::{
    actors::Caller,
    issues::{InvalidTitle, Title},
    products::{InvalidProductName, ProductName},
};
use sqlx::PgPool;
use thiserror::Error;

use super::{
    Created, Issue,
    store::{self, NewIssue},
};
use crate::{
    history::{Change, Entry},
    keys::Key as _,
    pages::Slice,
};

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
    let entry = Entry {
        actor: caller.into(),
        product,
        subject: format!("issue/{}", issue.number),
        fact: Created {
            id: issue.id.uuid(),
        },
    };
    change.record(entry)?.save().await?;
    Ok(issue)
}
