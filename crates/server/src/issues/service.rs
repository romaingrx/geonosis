use kernel::issues::{InvalidTitle, IssueState, Title};
use sqlx::PgPool;
use thiserror::Error;

use super::store::{self, Issue};

#[derive(Debug, Error)]
pub(super) enum IssueError {
    #[error("issue {0} does not exist")]
    NotFound(i32),
    #[error(transparent)]
    InvalidTitle(#[from] InvalidTitle),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

pub(super) async fn get(pool: &PgPool, number: i32) -> Result<Issue, IssueError> {
    store::find(pool, number)
        .await?
        .ok_or(IssueError::NotFound(number))
}

pub(super) async fn create(pool: &PgPool, title: &str) -> Result<Issue, IssueError> {
    let title = Title::parse(title)?;
    Ok(store::insert(pool, &title, IssueState::Plan).await?)
}
