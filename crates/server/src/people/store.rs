use std::collections::BTreeMap;

use kernel::ids::PersonId;
use sqlx::PgExecutor;
use uuid::Uuid;

use super::Login;
use crate::keys::{Key as _, KeyColumn};

pub(super) async fn insert_actor(db: impl PgExecutor<'_>, login: &Login) -> sqlx::Result<PersonId> {
    let id = sqlx::query_scalar!(
        r#"insert into actor (kind, name) values ('person', $1) returning id as "id: KeyColumn""#,
        login.as_str(),
    )
    .fetch_one(db)
    .await?;
    Ok(id.into())
}

pub(super) async fn find(db: impl PgExecutor<'_>, login: &Login) -> sqlx::Result<Option<PersonId>> {
    let id = sqlx::query_scalar!(
        r#"select id as "id: KeyColumn" from person where lower(login) = lower($1)"#,
        login.as_str(),
    )
    .fetch_optional(db)
    .await?;
    Ok(id.map(Into::into))
}

/// Saves the person under the new id, or returns the id of the one who exists.
pub(super) async fn find_or_insert(
    db: impl PgExecutor<'_>,
    new: PersonId,
    login: &Login,
) -> sqlx::Result<PersonId> {
    // An update that changes nothing makes Postgres return the row that exists.
    let id = sqlx::query_scalar!(
        r#"insert into person (id, login) values ($1, $2)
        on conflict (lower(login)) do update set login = person.login
        returning id as "id: KeyColumn""#,
        new.uuid(),
        login.as_str(),
    )
    .fetch_one(db)
    .await?;
    Ok(id.into())
}

/// Whether they were no admin before.
pub(super) async fn make_admin(db: impl PgExecutor<'_>, person: PersonId) -> sqlx::Result<bool> {
    let made = sqlx::query!(
        "update person set is_admin = true where id = $1 and not is_admin",
        person.uuid(),
    )
    .execute(db)
    .await?;
    Ok(made.rows_affected() == 1)
}

/// Also of those who lost their access.
pub(crate) async fn names(
    db: impl PgExecutor<'_>,
    people: &[Uuid],
) -> sqlx::Result<BTreeMap<Uuid, String>> {
    let rows = sqlx::query!("select id, name from actor where id = any($1)", people)
        .fetch_all(db)
        .await?;
    Ok(rows.into_iter().map(|row| (row.id, row.name)).collect())
}
