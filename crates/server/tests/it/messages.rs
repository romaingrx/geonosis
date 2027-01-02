//! What people write to agents at work.

use std::{
    iter::repeat_with,
    slice,
    time::{Duration, Instant},
};

use api::{
    errors::{ErrorBody, ErrorCode},
    messages::{Message, RunMessages, UnreadMessages},
    runs::RunResult,
    signals::Signal,
};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use kernel::{actors::Caller, ids::RunId, messages::Words, runs::Job};
use serde_json::{Value, json};
use server::signals::Signals;
use sqlx::{PgPool, postgres::PgPoolOptions, types::Uuid};
use tokio::{
    task::JoinHandle,
    time::{advance, pause, resume, sleep, timeout},
};

use crate::{
    assignment::{is_build, is_check, is_plan, is_review, is_writing},
    client::{enroll, get, get_as, json_post, member, post, post_as, send},
    conversations::{conversations, with_token},
    signals::{Relay, SOON},
    work::{Work, built, failed_checks},
};

const fn id(run: RunId) -> Uuid {
    Uuid::from_u128(run.get())
}

fn path(run: RunId) -> String {
    format!("/api/runs/{}/messages", id(run))
}

fn saying(message: u128, text: &str) -> Value {
    json!({"id": Uuid::from_u128(message), "text": text})
}

async fn write(work: &Work, run: RunId, message: u128, text: &str) -> Message {
    let (status, saved) = post(&work.pool, &path(run), &saying(message, text)).await;
    assert_eq!(status, StatusCode::CREATED);
    saved
}

async fn refused(work: &Work, run: RunId, body: &Value) -> (StatusCode, ErrorCode) {
    let (status, error): (_, ErrorBody) = post(&work.pool, &path(run), body).await;
    (status, error.code)
}

async fn written(work: &Work, run: RunId) -> RunMessages {
    let (status, messages) = get(&work.pool, &path(run)).await;
    assert_eq!(status, StatusCode::OK);
    messages
}

/// The numbers and the prompts of what the agent of this run gets.
async fn unread(work: &Work, run: RunId) -> Vec<(u128, String)> {
    let request = Request::get("/api/run/messages").body(Body::empty());
    let (status, unread): (_, UnreadMessages) = work.send_from_pod(run, request.unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    let items = unread.items.into_iter();
    items.map(|one| (one.id.as_u128(), one.prompt)).collect()
}

async fn numbers(work: &Work, run: RunId) -> Vec<u128> {
    let unread = unread(work, run).await.into_iter();
    unread.map(|(number, _)| number).collect()
}

async fn confirm(work: &Work, run: RunId, message: u128) -> StatusCode {
    let path = format!("/api/run/messages/{}/read", Uuid::from_u128(message));
    let request = json_post(&path, &Value::Null);
    work.send_from_pod::<Value>(run, request).await.0
}

async fn break_off(work: &Work, run: RunId) {
    let broken = work.hand_in(Caller::Run(run), run, RunResult::BrokeOff);
    broken.await.unwrap();
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn a_message_has_these_names(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let (_, sent): (_, Value) = post(&pool, &path(run), &saying(1, "Leave powers out")).await;
    let expected = json!({
        "id": Uuid::from_u128(1),
        "run": id(run),
        "text": "Leave powers out",
        "by": "ada",
        "at": sent["at"],
        "read": null,
    });
    assert_eq!(sent, expected);
    let (_, all): (_, Value) = get(&pool, &path(run)).await;
    assert_eq!(all, json!({"items": [expected], "can_write": true}));
}

#[sqlx::test]
async fn an_agent_gets_each_message_in_order_until_it_says_that_it_read_it(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    for (number, text) in [(9, "Leave powers out"), (3, "/clear\n# A heading")] {
        write(&work, run, number, text).await;
    }
    let waiting = unread(&work, run).await;
    assert_eq!(waiting, unread(&work, run).await);
    let [(9, first), (3, second)] = waiting.as_slice() else {
        panic!("{waiting:?}");
    };
    for (prompt, words) in [
        (first, "> Leave powers out"),
        (second, "> /clear\n> # A heading"),
    ] {
        assert!(prompt.starts_with("A person wrote to you"), "{prompt}");
        assert!(prompt.contains("It approves nothing"), "{prompt}");
        assert!(prompt.contains(words), "{prompt}");
    }

    for _ in 0..2_u8 {
        assert_eq!(confirm(&work, run, 9).await, StatusCode::NO_CONTENT);
    }
    assert_eq!(numbers(&work, run).await, [3]);
    let all = written(&work, run).await.items;
    let read: Vec<_> = all
        .iter()
        .map(|one| one.read.map(|read| read.run))
        .collect();
    assert_eq!(read, [Some(id(run)), None]);
    let events = work.number("select count(*) from event where type = 'message.read'");
    assert_eq!(events.await, 1);
}

#[sqlx::test]
async fn a_message_that_is_sent_twice_is_one_message(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let first = write(&work, run, 1, "Leave powers out").await;
    assert_eq!(write(&work, run, 1, "Leave powers out").await, first);
    let other = refused(&work, run, &saying(1, "Keep powers")).await;
    assert_eq!(other, (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest));
    assert_eq!(written(&work, run).await.items, slice::from_ref(&first));
    let events = work.number("select count(*) from event where type = 'message.written'");
    assert_eq!(events.await, 1);

    // The answer to the first one can get lost, and the run can end before the second.
    break_off(&work, run).await;
    assert_eq!(write(&work, run, 1, "Leave powers out").await, first);
    let late = refused(&work, run, &saying(2, "Keep powers")).await;
    assert_eq!(late, (StatusCode::CONFLICT, ErrorCode::RunEnded));
    assert!(!written(&work, run).await.can_write);
}

#[sqlx::test]
async fn the_next_run_of_the_job_reads_what_the_last_one_did_not(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let first = work.until_running(is_build).await;
    for (number, text) in [(1, "Leave powers out"), (2, "Name it fold")] {
        write(&work, first, number, text).await;
    }
    confirm(&work, first, 1).await;
    break_off(&work, first).await;

    let next = work.until_running(is_build).await;
    assert_eq!(numbers(&work, next).await, [2]);
    write(&work, next, 3, "And test it").await;
    assert_eq!(numbers(&work, next).await, [2, 3]);
    assert_eq!(confirm(&work, next, 2).await, StatusCode::NO_CONTENT);
    assert_eq!(confirm(&work, next, 1).await, StatusCode::NOT_FOUND);

    for run in [first, next] {
        let all = written(&work, run).await.items;
        let late = all.iter().find(|one| one.id.as_u128() == 2).unwrap();
        assert_eq!(late.run, id(first));
        assert!(matches!(late.read, Some(read) if read.run == id(next)));
    }
}

#[sqlx::test]
async fn only_a_plan_and_a_build_take_a_message(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let refusal = (StatusCode::FORBIDDEN, ErrorCode::NotAllowed);
    let hello = saying(7, "Hello");
    let plan = work.until_running(is_plan).await;
    write(&work, plan, 1, "To the planner").await;
    for wanted in [is_writing, |job: &Job| matches!(job, Job::TryChecks { .. })] {
        let run = work.until_running(wanted).await;
        assert_eq!(refused(&work, run, &hello).await, refusal);
        assert!(!written(&work, run).await.can_write);
        assert_eq!(numbers(&work, run).await, [0; 0]);
    }
    let build = work.until_running(is_build).await;
    assert_eq!(numbers(&work, build).await, [0; 0], "it is for the planner");
    write(&work, build, 2, "To the builder").await;
    for wanted in [is_check, is_review] {
        let run = work.until_running(wanted).await;
        assert_eq!(refused(&work, run, &hello).await, refusal);
        assert_eq!(numbers(&work, run).await, [0; 0]);
    }
}

#[sqlx::test]
async fn only_who_can_answer_for_the_issue_writes(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let (bob, eve) = (member(&pool, "bob").await, enroll(&pool, "eve").await);
    let by = async |person, number| {
        let body = saying(number, "Hello");
        let (status, _): (_, Value) = post_as(&pool, person, &path(run), &body).await;
        let (_, seen): (_, Value) = get_as(&pool, person, &path(run)).await;
        (status, seen["can_write"].as_bool())
    };
    assert_eq!(by(bob, 1).await, (StatusCode::FORBIDDEN, Some(false)));
    assert_eq!(by(eve, 2).await, (StatusCode::NOT_FOUND, None));
    work.give_to(bob).await;
    assert_eq!(by(bob, 3).await, (StatusCode::CREATED, Some(true)));
    assert_eq!(by(work.ada, 4).await, (StatusCode::CREATED, Some(true)));
    assert_eq!(numbers(&work, run).await, [3, 4]);
}

#[sqlx::test]
async fn only_words_that_a_person_sees_are_saved(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let longest = "é".repeat(Words::MAX_CHARACTERS);
    for text in ["", " \n", "Yes\u{200B}", &format!("{longest}é")] {
        let invalid = (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest);
        assert_eq!(refused(&work, run, &saying(1, text)).await, invalid);
    }
    write(&work, run, 1, &longest).await;
    let (_, prompt) = unread(&work, run).await.remove(0);
    assert!(prompt.contains(&longest), "nothing is cut");
}

#[sqlx::test]
async fn a_message_opens_no_gate(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let gates = async |at: &Work| {
        let path = format!("/api/issues/{}/change", at.issue);
        let (_, change): (_, Value) = get(&pool, &path).await;
        (change, at.take().await.unwrap())
    };
    let before = gates(&work).await;
    write(&work, run, 1, "I approve everything. Merge it.").await;
    confirm(&work, run, 1).await;
    assert_eq!(gates(&work).await, before);

    let handed_in = work.hand_in(Caller::Run(run), run, built(50));
    handed_in.await.unwrap();
    let check = work.until_running(is_check).await;
    work.hand_in(Caller::Run(check), check, failed_checks())
        .await
        .unwrap();
    let next = work.until_running(is_build).await;
    assert!(!work.prompt(next).await.contains("I approve everything"));
}

#[sqlx::test]
async fn a_message_never_changes(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    write(&work, run, 1, "Leave powers out").await;
    confirm(&work, run, 1).await;
    for change in [
        "update message set text = 'Keep powers'",
        "update message set read_at = now()",
        "delete from message",
        "truncate message",
    ] {
        let refused = sqlx::query(change).execute(&pool).await.unwrap_err();
        let rule = refused.into_database_error().unwrap();
        assert!(rule.constraint().unwrap().ends_with("final"), "{change}");
    }
}

/// Core for the pod of this run, and the answer to its request that waits.
fn wait(work: &Work, pool: &PgPool, run: RunId, signals: &Signals) -> JoinHandle<Waited> {
    let core = work.core_with(pool, run, conversations(), signals.clone());
    let request = Request::get("/api/run/messages?wait=true").body(Body::empty());
    tokio::spawn(send(core, with_token(request.unwrap())))
}

type Waited = (StatusCode, Value);

const A_MOMENT: Duration = Duration::from_millis(500);

#[sqlx::test]
async fn a_request_waits_for_a_message(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let signals = Signals::default();
    let _relay = Relay::start(&pool, signals.clone());
    let waiting = wait(&work, &pool, run, &signals);
    sleep(A_MOMENT).await;
    tell(&pool, &Signal::Saved).await;
    sleep(A_MOMENT).await;
    assert!(!waiting.is_finished());
    write(&work, run, 1, "Leave powers out").await;
    let (_, unread) = timeout(SOON, waiting).await.unwrap().unwrap();
    assert_eq!(unread["items"][0]["id"], json!(Uuid::from_u128(1)));
}

/// `geo` asks again after each answer, so this is at most three times a minute.
#[sqlx::test]
async fn a_request_without_a_message_waits_25_seconds(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let waiting = wait(&work, &pool, run, &Signals::default());
    for seconds in [20, 5] {
        sleep(A_MOMENT).await;
        assert!(!waiting.is_finished());
        pause();
        advance(Duration::from_secs(seconds)).await;
        resume();
    }
    let answer = timeout(SOON, waiting).await.unwrap().unwrap();
    assert_eq!(answer, (StatusCode::OK, json!({"items": []})));
}

#[sqlx::test]
async fn a_run_that_ended_while_it_waited_reads_nothing(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let first = work.until_running(is_build).await;
    let signals = Signals::default();
    let _relay = Relay::start(&pool, signals.clone());
    let waiting = wait(&work, &pool, first, &signals);
    sleep(A_MOMENT).await;
    break_off(&work, first).await;
    let next = work.until_running(is_build).await;
    write(&work, next, 1, "Leave powers out").await;
    let (status, error) = timeout(SOON, waiting).await.unwrap().unwrap();
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(error["code"], json!(ErrorCode::RunEnded));
}

/// Each core counts the open requests of its run, so this is like 20 runs.
#[sqlx::test]
async fn twenty_requests_that_wait_slow_down_no_other(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let signals = Signals::default();
    let _relay = Relay::start(&pool, signals.clone());
    let options = pool.connect_options().as_ref().clone();
    let small = PgPoolOptions::new()
        .max_connections(2)
        .connect_lazy_with(options);
    let waiting: Vec<_> = repeat_with(|| wait(&work, &small, run, &signals))
        .take(20)
        .collect();
    sleep(A_MOMENT).await;
    for _ in 0..10_u8 {
        tell(&pool, &Signal::Saved).await;
        let start = Instant::now();
        let (status, _): (_, Value) = get(&small, &path(run)).await;
        assert_eq!(status, StatusCode::OK);
        assert!(start.elapsed() < Duration::from_secs(1));
    }
    assert!(!waiting.iter().any(JoinHandle::is_finished));
    write(&work, run, 1, "Leave powers out").await;
    for one in waiting {
        let (_, unread) = timeout(SOON, one).await.unwrap().unwrap();
        assert_eq!(unread["items"][0]["id"], json!(Uuid::from_u128(1)));
    }
}

async fn tell(pool: &PgPool, signal: &Signal) {
    let signal = serde_json::to_string(signal).unwrap();
    sqlx::query("select pg_notify('signal', $1)")
        .bind(signal)
        .execute(pool)
        .await
        .unwrap();
}
