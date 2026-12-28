use std::collections::BTreeMap;

use kernel::{
    actors::Actor,
    ids::{DecisionId, RunId},
    products::ProductName,
};
use serde::Serialize;
use server::{
    events::{Detail, Event, InvalidName, Name},
    history::{Change, Entry, Fact, Saved, Subject},
    numbers::{GoalNumber, IssueNumber},
};
use sqlx::{PgPool, types::Uuid};
use time::OffsetDateTime;
use tokio::task::JoinSet;

use crate::client::ada;

#[derive(Serialize)]
struct Moved {
    number: i32,
}

impl Fact for Moved {
    const NAME: &'static str = "test.moved";
    const VERSION: i32 = 1;
}

fn moved(number: i32) -> Entry {
    let product = ProductName::parse("poggle").unwrap();
    let subject = Subject::Issue(IssueNumber::new(number));
    Entry::new(&product, subject, &Moved { number }).unwrap()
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
        let change = Change::begin(&pool, Actor::Core).await.unwrap();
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
    assert_eq!(subjects, ["pull_request/12", "issue/1", "issue/2"]);
    let saved: (String, serde_json::Value) =
        sqlx::query_as("select outside, data from event where source = 'github'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(
        saved,
        ("github/ada".to_owned(), serde_json::json!({"number": 12}))
    );
}

#[sqlx::test]
async fn every_actor_can_be_saved(pool: PgPool) {
    let person = ada(&pool).await;
    let run: Uuid = sqlx::query_scalar(
        "insert into run (product, job, place, core_version, expires_at)
        values ('poggle', 'live_check', 'pod', '1', now()) returning id",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let outside = Actor::Outside {
        source: "github".to_owned(),
        account: Some("ada".to_owned()),
    };
    let actors = [
        ("person", Actor::Person(person)),
        ("geo", Actor::Geo(person)),
        ("run", Actor::Run(RunId::new(run.as_u128()))),
        ("core", Actor::Core),
        ("outside", outside),
    ];
    for (name, actor) in actors {
        let change = Change::begin(&pool, actor).await.unwrap();
        change.record(moved(1)).save().await.unwrap();
        let saved: String =
            sqlx::query_scalar("select actor::text from event order by seq desc limit 1")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(saved, name);
    }
}

#[sqlx::test]
async fn a_source_without_accounts_can_be_saved(pool: PgPool) {
    let change = Change::begin(&pool, Actor::Core).await.unwrap();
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
                let change = Change::begin(&pool, Actor::Core).await.unwrap();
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
        Subject::Goal(goal),
        Subject::Issue(issue),
        Subject::Run(run),
        Subject::Decision(decision),
    ]
    .map(|subject| subject.to_string());
    assert_eq!(
        names,
        [
            "goal/3",
            "issue/12",
            "run/00000000-0000-0000-0000-000000000007",
            "decision/00000000-0000-0000-0000-000000000008",
        ]
    );
}
