use api::feed::Author;
use kernel::actors::{Actor, By};
use serde_json::Value;
use sqlx::PgExecutor;
use time::OffsetDateTime;
use uuid::Uuid;

use super::{Entry, Past, Saved, Subject, facts::SavedFact};
use crate::{columns::json, events::Event, keys::Key as _, pages::Slice};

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
            name: entry.fact.name,
            version: entry.version,
            product: entry.product.map(|product| product.as_str().to_owned()),
            subject: entry.subject,
            time: None,
            data: entry.fact.data,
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

/// Everything that Geonosis itself wrote about one subject, from old to new.
pub(crate) async fn facts<S: Subject>(
    db: impl PgExecutor<'_>,
    subject: S,
) -> sqlx::Result<Vec<S::Fact>> {
    let rows = sqlx::query!(
        r#"select version, type as "name", data from event
        where source = $1 and subject = $2 order by seq"#,
        OWN,
        subject.name(),
    );
    rows.fetch_all(db)
        .await?
        .into_iter()
        .map(|row| {
            let fact = SavedFact {
                name: row.name,
                data: row.data,
            };
            fact.read::<S>(row.version)
        })
        .collect()
}

/// What Geonosis itself wrote about these subjects, from new to old. An outside event could
/// name any subject.
#[expect(
    clippy::as_conversions,
    reason = "sqlx reads this `as` as the type of the parameter"
)]
pub(crate) async fn page(
    db: impl PgExecutor<'_>,
    subjects: &[String],
    slice: &Slice<i64>,
) -> sqlx::Result<Vec<Past>> {
    let rows = sqlx::query!(
        r#"select seq, event.id::uuid as "id!", time, event.subject, version, type as "name", data,
            actor.kind as "kind: ActorColumn", actor.name as "actor", behind.name as "behind?"
        from event
        join actor on actor.id = actor_id
        left join actor behind on behind.id = person_id
        where source = $1 and subject = any($2) and ($3::bigint is null or seq < $3)
        order by seq desc
        limit $4"#,
        OWN,
        subjects as &[String],
        slice.after,
        slice.rows(),
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|row| Past {
            seq: row.seq,
            id: row.id,
            at: row.time,
            by: match row.kind {
                ActorColumn::Person => Author::Person { name: row.actor },
                ActorColumn::App => Author::App {
                    name: row.actor,
                    person: row.behind,
                },
            },
            subject: row.subject,
            version: row.version,
            fact: SavedFact {
                name: row.name,
                data: row.data,
            },
        })
        .collect())
}
