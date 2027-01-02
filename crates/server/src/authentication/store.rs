use auth::TokenHash;
use kernel::ids::PersonId;
use sqlx::PgExecutor;

use super::settings::{SESSION_REST, SESSION_STEP};
use crate::keys::{Key as _, KeyColumn};

pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    token: &TokenHash,
    person: PersonId,
) -> sqlx::Result<()> {
    sqlx::query!(
        "insert into session (token_hash, person_id) values ($1, $2)",
        token.as_bytes(),
        person.uuid(),
    )
    .execute(db)
    .await?;
    Ok(())
}

/// Whose session it is. Each use makes it live longer, which is saved once in a while.
pub(super) async fn person(
    db: impl PgExecutor<'_>,
    token: &TokenHash,
) -> sqlx::Result<Option<PersonId>> {
    let id = sqlx::query_scalar!(
        r#"with used as (
            update session set used_at = now()
            where token_hash = $1
                and used_at > now() - make_interval(secs => $2)
                and used_at < now() - make_interval(secs => $3)
        )
        select person_id as "id: KeyColumn" from session
        where token_hash = $1 and used_at > now() - make_interval(secs => $2)"#,
        token.as_bytes(),
        SESSION_REST.as_seconds_f64(),
        SESSION_STEP.as_seconds_f64(),
    )
    .fetch_optional(db)
    .await?;
    Ok(id.map(Into::into))
}

pub(super) async fn delete(db: impl PgExecutor<'_>, token: &TokenHash) -> sqlx::Result<()> {
    sqlx::query!(
        "delete from session where token_hash = $1",
        token.as_bytes()
    )
    .execute(db)
    .await?;
    Ok(())
}

pub(super) async fn delete_old(db: impl PgExecutor<'_>) -> sqlx::Result<()> {
    sqlx::query!(
        "delete from session where used_at <= now() - make_interval(secs => $1)",
        SESSION_REST.as_seconds_f64(),
    )
    .execute(db)
    .await?;
    Ok(())
}
