//! Loads what the kernel needs to decide what a caller may do.

mod store;

use kernel::{
    actors::Caller,
    authorization::{Channel, Denied, Principal},
    products::ProductName,
};
use sqlx::PgConnection;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AuthorizeError {
    #[error(transparent)]
    Denied(#[from] Denied),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl AuthorizeError {
    /// Answers with `hidden`, as for something that does not exist, when the caller must not
    /// see it.
    pub(crate) fn or_hidden<E: From<Denied> + From<sqlx::Error>>(self, hidden: E) -> E {
        match self {
            Self::Denied(Denied::Hidden) => hidden,
            Self::Denied(Denied::Refused) => Denied::Refused.into(),
            Self::Database(error) => error.into(),
        }
    }
}

/// Holds the role until the transaction ends, so nobody can take it away before.
pub(crate) async fn identify(
    db: &mut PgConnection,
    caller: Caller,
    product: &ProductName,
) -> Result<(Principal, Channel), AuthorizeError> {
    let (person, channel) = match caller {
        Caller::Web(person) => (person, Channel::Web),
        Caller::Geo(person) => (person, Channel::Geo),
        Caller::Run(run) => {
            let run = store::run(&mut *db, run, product).await?;
            let run = run.ok_or(Denied::Hidden)?;
            (run.person, Channel::Run { issue: run.issue })
        }
    };
    let role = store::hold_role(db, person, product).await?;
    Ok((Principal { person, role }, channel))
}
