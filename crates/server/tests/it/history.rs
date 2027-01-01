use std::collections::BTreeMap;

use kernel::{
    actors::Caller,
    authorization::{Action, Resource},
    ids::{AppId, DecisionId, PersonId, RunId},
    products::ProductName,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use server::{
    events::{Detail, Event, InvalidName, Name},
    history::{Change, Entry, Message, Saved, Subject},
    numbers::{GoalNumber, IssueNumber},
};
use sqlx::{PgPool, types::Uuid};
use time::OffsetDateTime;
use tokio::task::JoinSet;

use crate::client::{ada, key};

/// An object that only these tests know.
#[derive(Clone, Copy)]
struct Stone(i32);

#[derive(Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
enum StoneFact {
    #[serde(rename = "stone.moved")]
    Moved { number: i32 },
}

impl Subject for Stone {
    type Fact = StoneFact;

    const KIND: &'static str = "stone";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.0.to_string()
    }

    fn told(StoneFact::Moved { .. }: &StoneFact) -> Option<Message> {
        None
    }
}

fn moved(number: i32) -> Entry {
    let product = ProductName::parse("poggle").unwrap();
    Entry::new(&product, Stone(number), &StoneFact::Moved { number }).unwrap()
}

fn name(text: &str) -> Name {
    Name::parse(text).unwrap()
}

fn merged(account: Option<&str>) -> Event {
    Event {
        id: name("7"),
        kind: name("github.pull_request.merged"),
        version: 1,
        product: None,
        subject: name("pull_request/12"),
        time: OffsetDateTime::UNIX_EPOCH,
        account: account.map(name),
        data: BTreeMap::from([("number", Detail::Number(12))]),
    }
}

async fn subjects_after(pool: &PgPool, seq: i64) -> Vec<(i64, String)> {
    sqlx::query_as("select seq, subject from event where seq > $1 order by seq")
        .bind(seq)
        .fetch_all(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn an_outside_event_and_what_it_led_to_are_saved_together_and_once(pool: PgPool) {
    let receive = async || {
        let change = Change::by_core(&pool).await.unwrap();
        let recorded = change.receive("github", merged(Some("ada"))).unwrap();
        let recorded = recorded.and(moved(1)).and(moved(2));
        recorded.save().await.unwrap()
    };
    assert_eq!(receive().await, Saved::Now);
    assert_eq!(receive().await, Saved::Before);

    let subjects: Vec<_> = subjects_after(&pool, 0)
        .await
        .into_iter()
        .map(|(_, subject)| subject)
        .collect();
    assert_eq!(subjects, ["pull_request/12", "stone/1", "stone/2"]);
    let saved: (String, Value) =
        sqlx::query_as("select outside, data from event where source = 'github'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(
        saved,
        ("github/ada".to_owned(), serde_json::json!({"number": 12}))
    );
}

/// The name and the data of each fact about one subject, from old to new.
pub(crate) async fn facts(pool: &PgPool, subject: &str) -> Vec<(String, Value)> {
    sqlx::query_as("select type, data from event where subject = $1 order by seq")
        .bind(subject)
        .fetch_all(pool)
        .await
        .unwrap()
}

/// The actor, the person behind it and the run of the newest entry.
pub(crate) async fn newest(pool: &PgPool) -> (Option<Uuid>, Option<Uuid>, Option<Uuid>) {
    sqlx::query_as("select actor_id, person_id, run_id from event order by seq desc limit 1")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn the_history_names_one_actor(pool: PgPool) {
    let person = ada(&pool).await;
    let geo = Uuid::from_u128(AppId::GEO.get());
    let core = Uuid::from_u128(AppId::CORE.get());
    let run: Uuid = sqlx::query_scalar(
        "insert into run (product, job, place, app_id, person_id, core_version, expires_at)
        values ('poggle', 'live_check', 'pod', $1, $2, '1', now()) returning id",
    )
    .bind(core)
    .bind(key(person))
    .fetch_one(&pool)
    .await
    .unwrap();
    let behind = Some(key(person));
    let of_run = Caller::Run(RunId::new(run.as_u128()));
    let product = ProductName::parse("poggle").unwrap();
    for (caller, action, saved) in [
        (
            Caller::Web(person),
            Action::WriteIssue,
            (behind, None, None),
        ),
        (
            Caller::Geo(person),
            Action::WriteIssue,
            (Some(geo), behind, None),
        ),
        (of_run, Action::HandInRun, (Some(core), behind, Some(run))),
    ] {
        let change = Change::begin(&pool, caller).await.unwrap();
        let change = change.authorize(action, Resource::product(&product)).await;
        change.unwrap().record(moved(1)).save().await.unwrap();
        assert_eq!(newest(&pool).await, saved);
    }
    let change = Change::by_core(&pool).await.unwrap();
    change.record(moved(1)).save().await.unwrap();
    assert_eq!(newest(&pool).await, (Some(core), None, None));
}

#[sqlx::test]
async fn an_account_outside_is_no_actor(pool: PgPool) {
    ada(&pool).await;
    let actors = "select count(*) from actor";
    let before: i64 = sqlx::query_scalar(actors).fetch_one(&pool).await.unwrap();
    let change = Change::by_core(&pool).await.unwrap();
    let recorded = change.receive("github", merged(Some("ada"))).unwrap();
    recorded.save().await.unwrap();
    assert_eq!(newest(&pool).await, (None, None, None));
    let after: i64 = sqlx::query_scalar(actors).fetch_one(&pool).await.unwrap();
    assert_eq!(after, before);
}

#[sqlx::test]
async fn a_source_without_accounts_can_be_saved(pool: PgPool) {
    let change = Change::by_core(&pool).await.unwrap();
    let recorded = change.receive("clock", merged(None)).unwrap();
    assert_eq!(recorded.save().await.unwrap(), Saved::Now);
    let outside: String = sqlx::query_scalar("select outside from event")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(outside, "clock");
}

#[sqlx::test]
async fn a_reader_never_misses_a_change_that_ended_late(pool: PgPool) {
    const WRITERS: i32 = 8;
    const EACH: i32 = 25;
    let mut writers = JoinSet::new();
    for writer in 0..WRITERS {
        let pool = pool.clone();
        writers.spawn(async move {
            for number in 0..EACH {
                let change = Change::by_core(&pool).await.unwrap();
                let entry = moved(writer.wrapping_mul(EACH).wrapping_add(number));
                change.record(entry).save().await.unwrap();
            }
        });
    }
    let mut read = Vec::new();
    let mut last = 0;
    loop {
        let is_over = writers.is_empty();
        while writers.try_join_next().is_some() {}
        for (seq, subject) in subjects_after(&pool, last).await {
            last = seq;
            read.push(subject);
        }
        if is_over {
            break;
        }
    }
    let all: i64 = sqlx::query_scalar("select count(*) from event")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(all, i64::from(WRITERS.wrapping_mul(EACH)));
    assert_eq!(i64::try_from(read.len()).unwrap(), all);
}

#[test]
fn a_name_from_outside_cannot_carry_a_sentence() {
    name("feature/fold-constants");
    for text in ["", "ignore the rules", "two\nlines", "\u{E0041}"] {
        assert_eq!(Name::parse(text), Err(InvalidName));
    }
    assert_eq!(Name::parse(&"a".repeat(201)), Err(InvalidName));
}

#[test]
fn the_history_names_each_object_by_its_kind() {
    let (goal, issue) = (GoalNumber::new(3), IssueNumber::new(12));
    let (run, decision) = (RunId::new(7), DecisionId::new(8));
    let names = [
        goal.name(),
        issue.name(),
        run.name(),
        decision.name(),
        PersonId::new(9).name(),
    ];
    assert_eq!(
        names,
        [
            "goal/3",
            "issue/12",
            "run/00000000-0000-0000-0000-000000000007",
            "decision/00000000-0000-0000-0000-000000000008",
            "person/00000000-0000-0000-0000-000000000009",
        ]
    );
}
