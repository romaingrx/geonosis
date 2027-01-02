//! Which version of the setup the agents of an issue come from.

use api::{
    changes::ChangeDetails,
    errors::{ErrorBody, ErrorCode},
    feed::{Author, IssueChange, IssueEvent},
    issues::IssueSetup,
    pages::Page,
    runs::{Run, RunResult},
};
use axum::http::StatusCode;
use kernel::{actors::Caller, ids::PersonId};
use serde::de::DeserializeOwned;
use serde_json::Value;
use sqlx::PgPool;

use crate::{
    assignment::{is_build, is_plan},
    client::{get_as, member, post_as},
    work::{Work, setup},
};

async fn change_for(work: &Work, person: PersonId) -> ChangeDetails {
    let path = format!("/api/issues/{}/change", work.issue);
    let (status, change) = get_as(&work.pool, person, &path).await;
    assert_eq!(status, StatusCode::OK);
    change
}

async fn change(work: &Work) -> ChangeDetails {
    change_for(work, work.ada).await
}

async fn move_setup<T: DeserializeOwned>(work: &Work, person: PersonId) -> (StatusCode, T) {
    let path = format!("/api/issues/{}/setup", work.issue);
    post_as(&work.pool, person, &path, &Value::Null).await
}

async fn assert_moved(work: &Work, person: PersonId, version: i32) {
    let (status, setup): (_, IssueSetup) = move_setup(work, person).await;
    assert_eq!((status, setup), (StatusCode::OK, on(version, None)));
}

async fn assert_refused(work: &Work, person: PersonId, status: StatusCode, code: ErrorCode) {
    let (refused, error): (_, ErrorBody) = move_setup(work, person).await;
    assert_eq!((refused, error.code), (status, code));
}

/// The version and the model of the newest run.
fn newest(change: &ChangeDetails) -> (i32, &str, &str) {
    let Run { setup, agent, .. } = change.runs.last().unwrap();
    let setup = setup.as_ref().unwrap();
    (setup.version, &setup.agent, &agent.as_ref().unwrap().model)
}

const fn on(version: i32, newer: Option<i32>) -> IssueSetup {
    IssueSetup { version, newer }
}

const FIRST: (i32, &str, &str) = (1, "the-claude-builder", "claude-builder");
const SECOND: (i32, &str, &str) = (2, "the-claude-builder", "newer");

#[sqlx::test]
async fn an_issue_keeps_its_setup_and_a_new_one_gets_the_newest(pool: PgPool) {
    let mut work = Work::new(pool).await;
    assert_eq!(change(&work).await.setup, None);
    work.until_running(is_plan).await;
    assert_eq!(change(&work).await.setup, Some(on(1, None)));

    assert_eq!(work.change_builder("newer").await, 2);
    work.until_running(is_build).await;
    let first = change(&work).await;
    assert_eq!(newest(&first), FIRST);
    assert_eq!(first.setup, Some(on(1, Some(2))));

    work.seen.clear();
    work.issue = work.another_issue().await;
    work.until_running(is_build).await;
    let second = change(&work).await;
    assert_eq!(newest(&second), SECOND);
    assert_eq!(second.setup, Some(on(2, None)));
}

#[sqlx::test]
async fn the_owner_moves_an_issue_and_an_open_run_keeps_its_agent(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let build = work.until_running(is_build).await;
    work.change_builder("newer").await;
    assert_moved(&work, work.ada, 2).await;
    let moved = change(&work).await;
    assert_eq!(newest(&moved), FIRST);

    let path = format!("/api/issues/{}/history", work.issue);
    let (_, history): (_, Page<IssueEvent>) = get_as(&work.pool, work.ada, &path).await;
    let event = history.items.first().unwrap();
    assert_eq!(event.change, IssueChange::SetupMoved { from: 1, to: 2 });
    let name = "ada".to_owned();
    assert_eq!(event.by, Author::Person { name });

    // Again, it changes nothing.
    let events = "select count(*) from event";
    let before = work.number(events).await;
    assert_moved(&work, work.ada, 2).await;
    assert_eq!(work.number(events).await, before);

    work.hand_in(Caller::Run(build), build, RunResult::BrokeOff)
        .await
        .unwrap();
    work.until_running(is_build).await;
    assert_eq!(newest(&change(&work).await), SECOND);
}

#[sqlx::test]
async fn nobody_but_the_owner_moves_an_issue(pool: PgPool) {
    let bob = member(&pool, "bob").await;
    let mut work = Work::new(pool).await;
    work.until_running(is_plan).await;
    work.change_builder("newer").await;
    assert_eq!(change_for(&work, bob).await.setup, Some(on(1, None)));
    let (status, code) = (StatusCode::FORBIDDEN, ErrorCode::NotAllowed);
    assert_refused(&work, bob, status, code).await;

    // Also not an admin.
    work.give_to(bob).await;
    assert_eq!(change(&work).await.setup, Some(on(1, None)));
    assert_refused(&work, work.ada, status, code).await;
    assert_moved(&work, bob, 2).await;
}

#[sqlx::test]
async fn an_issue_without_a_run_or_a_closed_one_is_not_moved(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let (status, code) = (StatusCode::CONFLICT, ErrorCode::NotReady);
    assert_refused(&work, work.ada, status, code).await;

    work.until_running(is_plan).await;
    work.change_builder("newer").await;
    sqlx::query("update issue set state = 'closed', dropped_because = 'Done'")
        .execute(&work.pool)
        .await
        .unwrap();
    assert_eq!(change(&work).await.setup, Some(on(1, None)));
    assert_refused(&work, work.ada, status, code).await;
}

#[sqlx::test]
async fn a_setup_with_the_same_agents_is_not_offered(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_running(is_plan).await;
    let mut other_image = setup();
    "other".clone_into(&mut other_image.settings.image);
    assert_eq!(work.save_setup(&other_image).await, 2);
    assert_eq!(change(&work).await.setup, Some(on(1, None)));
}

#[sqlx::test]
async fn an_issue_from_before_goes_on_with_the_first_setup(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_running(is_plan).await;
    for script in [
        include_str!("before_setups.sql"),
        include_str!("../../migrations/0019_create_setup.sql"),
    ] {
        sqlx::raw_sql(script).execute(&pool).await.unwrap();
    }
    // A connection remembers the types from before.
    work.pool = PgPool::connect_with((*pool.connect_options()).clone())
        .await
        .unwrap();
    let before = change(&work).await;
    assert_eq!(before.setup, None);
    let plan = before.runs.last().unwrap();
    assert_eq!(plan.setup, None);
    assert_eq!(plan.agent.as_ref().unwrap().model, "claude-planner");

    assert_eq!(work.save_setup(&setup()).await, 1);
    assert_eq!(work.change_builder("newer").await, 2);
    assert_eq!(change(&work).await.setup, Some(on(1, Some(2))));
    work.until_running(is_build).await;
    assert_eq!(newest(&change(&work).await), FIRST);
}

#[sqlx::test]
async fn two_servers_that_start_together_save_one_version(pool: PgPool) {
    let work = Work::new(pool).await;
    let mut newer = setup();
    "other".clone_into(&mut newer.settings.image);
    let (one, other) = tokio::join!(work.save_setup(&newer), work.save_setup(&newer));
    assert_eq!((one, other), (2, 2));
}
