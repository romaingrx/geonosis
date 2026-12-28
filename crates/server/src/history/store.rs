use kernel::actors::Actor;
use serde::Serialize;
use serde_json::Value;
use sqlx::PgExecutor;
use time::OffsetDateTime;
use uuid::Uuid;

use super::{Entry, Fact, Saved};
use crate::{events::Event, keys::Key as _};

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
    actor: ActorColumn,
    person_id: Option<Uuid>,
    run_id: Option<Uuid>,
    outside: Option<String>,
}

#[derive(Clone, Copy, Debug, sqlx::Type)]
#[sqlx(type_name = "actor_kind", rename_all = "snake_case")]
enum ActorColumn {
    Person,
    Geo,
    Run,
    Core,
    Outside,
}

impl Row {
    pub(super) fn new<F: Fact>(entry: Entry<F>) -> sqlx::Result<Self> {
        let nobody = (None, None, None);
        let (actor, (person_id, run_id, outside)) = match entry.actor {
            Actor::Person(person) => (ActorColumn::Person, (Some(person.uuid()), None, None)),
            Actor::Geo(person) => (ActorColumn::Geo, (Some(person.uuid()), None, None)),
            Actor::Run(run) => (ActorColumn::Run, (None, Some(run.uuid()), None)),
            Actor::Core => (ActorColumn::Core, nobody),
            Actor::Outside { source, account } => {
                let outside =
                    account.map_or_else(|| source.clone(), |name| format!("{source}/{name}"));
                (ActorColumn::Outside, (None, None, Some(outside)))
            }
        };
        Ok(Self {
            source: OWN.to_owned(),
            id: None,
            name: F::NAME.to_owned(),
            version: F::VERSION,
            product: Some(entry.product.as_str().to_owned()),
            subject: entry.subject,
            time: None,
            data: json(&entry.fact)?,
            actor,
            person_id,
            run_id,
            outside,
        })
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
            actor: ActorColumn::Outside,
            person_id: None,
            run_id: None,
            outside: Some(account.unwrap_or_else(|| source.to_owned())),
        })
    }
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
    let written = sqlx::query!(
        "insert into event
            (source, id, type, product, subject, time, version, data, actor, person_id, run_id,
             outside)
        values ($1, coalesce($2, uuidv7()::text), $3, $4, $5, coalesce($6, now()), $7, $8, $9,
            $10, $11, $12)
        on conflict (source, id) do nothing",
        row.source,
        row.id,
        row.name,
        row.product,
        row.subject,
        row.time,
        row.version,
        row.data,
        row.actor as ActorColumn,
        row.person_id,
        row.run_id,
        row.outside,
    )
    .execute(db)
    .await?;
    Ok(if written.rows_affected() == 0 {
        Saved::Before
    } else {
        Saved::Now
    })
}

fn json(data: &impl Serialize) -> sqlx::Result<Value> {
    serde_json::to_value(data).map_err(|error| sqlx::Error::Encode(error.into()))
}
