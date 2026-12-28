use kernel::{
    actors::{Actor, By, Caller},
    ids::{PersonId, RunId},
    products::ProductName,
    rights::{Level, Way},
};
use serde_json::Value;
use sqlx::{PgConnection, PgExecutor};
use time::OffsetDateTime;
use uuid::Uuid;

use super::{Access, Entry, Saved};
use crate::{
    columns::json,
    events::Event,
    keys::{Key as _, KeyColumn},
};

/// What Geonosis itself writes has this source.
const OWN: &str = "geonosis";

#[derive(Debug)]
pub(super) struct Row {
    source: String,
    /// None for an own fact, which gets a new one.
    id: Option<String>,
    name: String,
    version: i32,
    product: Option<String>,
    subject: String,
    /// None for an own fact, which happens now.
    time: Option<OffsetDateTime>,
    data: Value,
    who: Who,
}

#[derive(Debug)]
enum Who {
    Here(By),
    /// Another system, with the account there if it has one.
    Outside(String),
}

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "actor_kind", rename_all = "snake_case")]
enum ActorColumn {
    Person,
    App,
}

/// The columns that say who did it. For a run, Postgres fills in its app and its person.
#[derive(Default)]
struct WhoColumns<'a> {
    actor_id: Option<Uuid>,
    actor_kind: Option<ActorColumn>,
    person_id: Option<Uuid>,
    run_id: Option<Uuid>,
    outside: Option<&'a str>,
}

impl<'a> From<&'a Who> for WhoColumns<'a> {
    fn from(who: &'a Who) -> Self {
        let actor = |id, kind| Self {
            actor_id: Some(id),
            actor_kind: Some(kind),
            ..Self::default()
        };
        match who {
            Who::Here(By::Own(Actor::Person(person))) => actor(person.uuid(), ActorColumn::Person),
            Who::Here(By::Own(Actor::App(app))) => actor(app.uuid(), ActorColumn::App),
            Who::Here(By::For { app, person }) => Self {
                person_id: Some(person.uuid()),
                ..actor(app.uuid(), ActorColumn::App)
            },
            Who::Here(By::Run(run)) => Self {
                actor_kind: Some(ActorColumn::App),
                run_id: Some(run.uuid()),
                ..Self::default()
            },
            Who::Outside(account) => Self {
                outside: Some(account),
                ..Self::default()
            },
        }
    }
}

impl Row {
    pub(super) fn new(by: By, entry: Entry) -> Self {
        Self {
            source: OWN.to_owned(),
            id: None,
            name: entry.name.to_owned(),
            version: entry.version,
            product: Some(entry.product.as_str().to_owned()),
            subject: entry.subject.to_string(),
            time: None,
            data: entry.data,
            who: Who::Here(by),
        }
    }

    pub(super) fn received(source: &str, event: Event) -> sqlx::Result<Self> {
        let account = event.account.map(|account| format!("{source}/{account}"));
        Ok(Self {
            source: source.to_owned(),
            id: Some(event.id.to_string()),
            name: event.kind.to_string(),
            version: event.version,
            product: event.product.map(|product| product.as_str().to_owned()),
            subject: event.subject.to_string(),
            time: Some(event.time),
            data: json(&event.data)?,
            who: Who::Outside(account.unwrap_or_else(|| source.to_owned())),
        })
    }
}

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "level", rename_all = "snake_case")]
enum LevelColumn {
    Member,
    Admin,
}

impl From<LevelColumn> for Level {
    fn from(level: LevelColumn) -> Self {
        match level {
            LevelColumn::Member => Self::Member,
            LevelColumn::Admin => Self::Admin,
        }
    }
}

/// None for a run that does not exist.
pub(super) async fn access(
    db: &mut PgConnection,
    caller: Caller,
    product: &ProductName,
) -> sqlx::Result<Option<Access>> {
    let (way, person) = match caller {
        Caller::Web(person) => (Way::Web, person),
        Caller::Geo(person) => (Way::Geo, person),
        Caller::Run(run) => match of_run(&mut *db, run, product).await? {
            Some(found) => found,
            None => return Ok(None),
        },
    };
    let level = hold_level(db, person, product).await?;
    Ok(Some(Access { way, person, level }))
}

async fn of_run(
    db: impl PgExecutor<'_>,
    run: RunId,
    product: &ProductName,
) -> sqlx::Result<Option<(Way, PersonId)>> {
    let row = sqlx::query!(
        r#"select issue_id as "issue: KeyColumn", person_id as "person: KeyColumn"
        from run where id = $1 and product = $2"#,
        run.uuid(),
        product.as_str(),
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| {
        let issue = row.issue.map(Into::into);
        (Way::Run { issue }, row.person.into())
    }))
}

/// Whoever removes this right waits until the change has ended.
async fn hold_level(
    db: &mut PgConnection,
    person: PersonId,
    product: &ProductName,
) -> sqlx::Result<Option<Level>> {
    sqlx::query!("select from person where id = $1 for share", person.uuid())
        .execute(&mut *db)
        .await?;
    sqlx::query!(
        "select from member where person_id = $1 and product = $2 for share",
        person.uuid(),
        product.as_str(),
    )
    .execute(&mut *db)
    .await?;
    let level = sqlx::query_scalar!(
        r#"select level_on($1, $2) as "level: LevelColumn""#,
        person.uuid(),
        product.as_str(),
    )
    .fetch_one(db)
    .await?;
    Ok(level.map(Level::from))
}

/// Waits until every other change that writes history has ended.
pub(super) async fn lock(db: impl PgExecutor<'_>) -> sqlx::Result<()> {
    sqlx::query!("select pg_advisory_xact_lock(hashtext('history'))")
        .execute(db)
        .await?;
    Ok(())
}

#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(super) async fn insert(db: impl PgExecutor<'_>, row: &Row) -> sqlx::Result<Saved> {
    let who = WhoColumns::from(&row.who);
    let written = sqlx::query!(
        "insert into event
            (source, id, type, product, subject, time, version, data, actor_kind, actor_id,
             person_id, run_id, outside)
        values ($1, coalesce($2, uuidv7()::text), $3, $4, $5, coalesce($6, now()), $7, $8, $9,
            coalesce($10, (select app_id from run where id = $12)),
            coalesce($11, (select person_id from run where id = $12)), $12, $13)
        on conflict (source, id) do nothing",
        row.source,
        row.id,
        row.name,
        row.product,
        row.subject,
        row.time,
        row.version,
        row.data,
        who.actor_kind as Option<ActorColumn>,
        who.actor_id,
        who.person_id,
        who.run_id,
        who.outside,
    )
    .execute(db)
    .await?;
    Ok(if written.rows_affected() == 0 {
        Saved::Before
    } else {
        Saved::Now
    })
}
