use std::collections::BTreeMap;

use kernel::ids::PersonId;
use sqlx::PgExecutor;
use uuid::Uuid;

use super::{Account, Login, System};
use crate::keys::{Key as _, KeyColumn};

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "system", rename_all = "snake_case")]
enum SystemColumn {
    Github,
}

impl From<System> for SystemColumn {
    fn from(system: System) -> Self {
        match system {
            System::Github => Self::Github,
        }
    }
}

pub(crate) async fn login(db: impl PgExecutor<'_>, person: PersonId) -> sqlx::Result<String> {
    sqlx::query_scalar!("select login from person where id = $1", person.uuid())
        .fetch_one(db)
        .await
}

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

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(crate) async fn of_account(
    db: impl PgExecutor<'_>,
    account: &Account,
) -> sqlx::Result<Option<PersonId>> {
    let id = sqlx::query_scalar!(
        r#"select person_id as "id: KeyColumn" from account where system = $1 and id = $2"#,
        SystemColumn::from(account.system) as SystemColumn,
        account.id,
    )
    .fetch_optional(db)
    .await?;
    Ok(id.map(Into::into))
}

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(crate) async fn account(
    db: impl PgExecutor<'_>,
    person: PersonId,
    system: System,
) -> sqlx::Result<Option<Account>> {
    let id = sqlx::query_scalar!(
        "select id from account where person_id = $1 and system = $2",
        person.uuid(),
        SystemColumn::from(system) as SystemColumn,
    )
    .fetch_optional(db)
    .await?;
    Ok(id.map(|id| Account { system, id }))
}

/// Whether nobody was in the way.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn link(
    db: impl PgExecutor<'_>,
    person: PersonId,
    account: &Account,
) -> sqlx::Result<bool> {
    let linked = sqlx::query!(
        "insert into account (system, id, person_id) values ($1, $2, $3) on conflict do nothing",
        SystemColumn::from(account.system) as SystemColumn,
        account.id,
        person.uuid(),
    )
    .execute(db)
    .await?;
    Ok(linked.rows_affected() == 1)
}

/// Whether they had another login before.
pub(super) async fn rename(
    db: impl PgExecutor<'_>,
    person: PersonId,
    login: &Login,
) -> sqlx::Result<bool> {
    let renamed = sqlx::query!(
        "with renamed as (
            update person set login = $2 where id = $1 and login <> $2 returning id
        )
        update actor set name = $2 from renamed where actor.id = renamed.id",
        person.uuid(),
        login.as_str(),
    )
    .execute(db)
    .await?;
    Ok(renamed.rows_affected() == 1)
}

/// Returns who was an admin until now.
pub(super) async fn demote_others(
    db: impl PgExecutor<'_>,
    person: PersonId,
) -> sqlx::Result<Vec<PersonId>> {
    let ids = sqlx::query_scalar!(
        r#"update person set is_admin = false where id <> $1 and is_admin
        returning id as "id: KeyColumn""#,
        person.uuid(),
    )
    .fetch_all(db)
    .await?;
    Ok(ids.into_iter().map(Into::into).collect())
}

/// Whether they were no admin before.
pub(super) async fn promote(db: impl PgExecutor<'_>, person: PersonId) -> sqlx::Result<bool> {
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
