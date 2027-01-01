use kernel::ids::PersonId;
use sqlx::PgExecutor;

use super::TokenHash;
use crate::keys::{Key as _, KeyColumn};

pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    token: &TokenHash,
    person: PersonId,
) -> sqlx::Result<()> {
    sqlx::query!(
        "insert into session (token_hash, person_id) values ($1, $2)",
        &token.0,
        person.uuid(),
    )
    .execute(db)
    .await?;
    Ok(())
}

/// Whose session it is. Each use makes it live longer, which is saved at most once an hour.
pub(super) async fn person(
    db: impl PgExecutor<'_>,
    token: &TokenHash,
) -> sqlx::Result<Option<PersonId>> {
    let id = sqlx::query_scalar!(
        r#"with used as (
            update session set used_at = now()
            where token_hash = $1
                and used_at > now() - interval '14 days'
                and used_at < now() - interval '1 hour'
        )
        select person_id as "id: KeyColumn" from session
        where token_hash = $1 and used_at > now() - interval '14 days'"#,
        &token.0,
    )
    .fetch_optional(db)
    .await?;
    Ok(id.map(Into::into))
}

pub(super) async fn delete(db: impl PgExecutor<'_>, token: &TokenHash) -> sqlx::Result<()> {
    sqlx::query!("delete from session where token_hash = $1", &token.0)
        .execute(db)
        .await?;
    Ok(())
}

pub(super) async fn delete_old(db: impl PgExecutor<'_>) -> sqlx::Result<()> {
    sqlx::query!("delete from session where used_at <= now() - interval '14 days'")
        .execute(db)
        .await?;
    Ok(())
}
