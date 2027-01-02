//! Loads what the kernel needs to decide what a caller may do.

mod store;

use kernel::{
    actors::Caller,
    authorization::{Action, Denied, Principal, Resource, authorize},
    ids::{AppId, PersonId},
    products::ProductName,
};
use sqlx::{PgConnection, PgExecutor};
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

/// Whether this person may do it on the page. For a read, which cannot hold their role.
pub(crate) async fn person_may(
    db: impl PgExecutor<'_>,
    person: PersonId,
    action: Action,
    resource: &Resource,
) -> sqlx::Result<bool> {
    let principal = self::person(db, person, &resource.product).await?;
    Ok(authorize(principal, action, resource).is_ok())
}

/// A person on the page. For a read, which cannot hold their role.
pub(crate) async fn person(
    db: impl PgExecutor<'_>,
    person: PersonId,
    product: &ProductName,
) -> sqlx::Result<Principal> {
    let role = store::role(db, person, product).await?;
    Ok(Principal::Person { person, role })
}

/// Holds the role in the same way as [`load_principal`].
pub(crate) async fn has_role(
    db: &mut PgConnection,
    person: PersonId,
    product: &ProductName,
) -> sqlx::Result<bool> {
    Ok(store::hold_role(db, person, product).await?.is_some())
}

/// Holds the role until the transaction ends, so nobody can take it away before.
pub(crate) async fn load_principal(
    db: &mut PgConnection,
    caller: Caller,
    product: &ProductName,
) -> Result<Principal, AuthorizeError> {
    Ok(match caller {
        Caller::Web(person) => Principal::Person {
            person,
            role: store::hold_role(db, person, product).await?,
        },
        Caller::Geo(person) => Principal::Delegated {
            app: AppId::GEO,
            person,
            role: store::hold_role(db, person, product).await?,
        },
        Caller::Run(run) => {
            let run = store::run(&mut *db, run, product).await?;
            let run = run.ok_or(Denied::Hidden)?;
            Principal::Run {
                person: run.person,
                role: store::hold_role(db, run.person, product).await?,
                issue: run.issue,
            }
        }
    })
}
