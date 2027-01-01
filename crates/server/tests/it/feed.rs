//! What the page of an issue shows about its past.

use std::collections::BTreeSet;

use api::{
    errors::{ErrorBody, ErrorCode},
    feed::{IssueChange, IssueEvent},
    goals::GoalText,
    pages::Page,
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    ids::AppId,
    issues::IssueState,
    runs::{Job, Moment},
    steps::Step,
};
use serde_json::{Value, json};
use server::{
    claims::Claims,
    events::{Event, Name},
    goals::{EditNumber, Goals, Words},
    history::Change,
    issues::Issues,
};
use sqlx::{PgPool, types::Uuid};
use time::{Duration, OffsetDateTime, format_description::well_known::Rfc3339};
use tokio::task;

use crate::{
    client::{enroll, get, get_as, key, lose_access, member},
    work::{REPO, Work, criterion, goal_text, planned, reason, service},
};

fn path(work: &Work) -> String {
    format!("/api/issues/{}/history", work.issue)
}

/// From old to new.
async fn history(work: &Work) -> Vec<IssueEvent> {
    let (status, page): (_, Page<IssueEvent>) =
        get(&work.pool, &format!("{}?limit=100", path(work))).await;
    assert_eq!((status, page.next), (StatusCode::OK, None));
    page.items.into_iter().rev().collect()
}

async fn finish(work: &mut Work) {
    work.run_until(|step| *step == Step::Advance(IssueState::Closed))
        .await;
}

/// What changed in the events of these kinds, with its author.
fn of_kinds(events: &[IssueEvent], kinds: &[&str]) -> Vec<(Value, Value)> {
    let json = |value: &IssueChange| serde_json::to_value(value).unwrap();
    events
        .iter()
        .map(|event| {
            (
                json(&event.change),
                serde_json::to_value(&event.by).unwrap(),
            )
        })
        .filter(|(change, _)| kinds.contains(&change["kind"].as_str().unwrap()))
        .collect()
}

fn person(name: &str) -> Value {
    json!({"kind": "person", "name": name})
}

fn app(name: &str, person: Option<&str>) -> Value {
    json!({"kind": "app", "name": name, "person": person})
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn an_event_has_these_names(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let (_, page): (_, Value) = get(&pool, &path(&work)).await;
    let (id, at): (String, String) = sqlx::query_as(
        r#"select id, to_char(time at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI') from event
        where subject = 'issue/1'"#,
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let event = &page["items"][0];
    assert!(event["at"].as_str().unwrap().starts_with(&at));
    assert_eq!(
        page,
        json!({
            "items": [{
                "id": id,
                "at": event["at"],
                "by": {"kind": "person", "name": "ada"},
                "change": {"kind": "created"},
            }],
            "next": null,
        })
    );
}

#[sqlx::test]
async fn the_whole_way_of_an_issue_is_there(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    finish(&mut work).await;
    let events = history(&work).await;

    let core = || app("Geonosis", None);
    let advanced = |from: &str, to: &str| {
        let change = json!({"kind": "advanced", "from": from, "to": to});
        (change, core())
    };
    assert_eq!(
        of_kinds(&events, &["advanced"]),
        [
            advanced("plan", "build"),
            advanced("build", "prove"),
            advanced("prove", "ship"),
            advanced("ship", "closed"),
        ]
    );

    let run: Uuid = sqlx::query_scalar("select id from run where job = 'plan'")
        .fetch_one(&pool)
        .await
        .unwrap();
    let mut planning = of_kinds(&events, &["run_asked", "run_started", "run_ended"]);
    planning.retain(|(change, _)| change["job"] == "plan");
    assert_eq!(
        planning,
        [
            (
                json!({"kind": "run_asked", "run": run, "job": "plan"}),
                core()
            ),
            (
                json!({"kind": "run_started", "run": run, "job": "plan"}),
                core()
            ),
            (
                json!({
                    "kind": "run_ended",
                    "run": run,
                    "job": "plan",
                    "outcome": "passed",
                    "cause": null,
                }),
                app("Factory", Some("ada"))
            ),
        ]
    );

    let decision: Uuid = sqlx::query_scalar("select id from decision where subject = 'merge'")
        .fetch_one(&pool)
        .await
        .unwrap();
    let question = "Can these commits go to main?";
    assert_eq!(
        of_kinds(&events, &["asked", "answered"]),
        [
            (
                json!({
                    "kind": "asked",
                    "decision": decision,
                    "topic": "merge",
                    "question": question,
                    "person": "ada",
                }),
                core()
            ),
            (
                json!({
                    "kind": "answered",
                    "decision": decision,
                    "topic": "merge",
                    "question": question,
                    "option": "yes",
                    "reason": {"kind": "shown", "text": "Good"},
                }),
                person("ada")
            ),
        ]
    );
}

#[sqlx::test]
async fn a_change_that_goes_back_says_why(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.fail_landing("test").await;
    work.run_until(|step| matches!(step, Step::Back { .. }))
        .await;
    let run: Uuid = sqlx::query_scalar("select id from run where job = 'land'")
        .fetch_one(&pool)
        .await
        .unwrap();
    let because = json!({"kind": "required_checks", "run": run});
    let core = || app("Geonosis", None);
    assert_eq!(
        of_kinds(&history(&work).await, &["went_back", "set_back"]),
        [
            (
                json!({"kind": "went_back", "from": "ship", "to": "build", "failed": true}),
                core()
            ),
            (json!({"kind": "set_back", "because": because}), core()),
        ]
    );
}

/// The words of a run can tell a builder about the hidden checks.
#[sqlx::test]
async fn nothing_that_a_run_said_is_there_but_the_plan(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    finish(&mut work).await;
    let (_, page): (_, Value) = get(&pool, &format!("{}?limit=100", path(&work))).await;
    let reports: i64 = work
        .number(
            "select count(*) from run where summary = 'Done' and report::text like '%no folding%'",
        )
        .await;
    assert_eq!(reports, 1);
    let answer = page.to_string();
    // A summary, a planted mistake, a verdict and a model.
    for words in ["Done", "no folding", "on_stub", "some-model"] {
        assert!(!answer.contains(words), "{words}");
    }
}

#[sqlx::test]
async fn a_new_plan_shows_the_one_before(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Build))
        .await;
    let new = Words::parse(GoalText {
        criteria: vec![criterion(2, "It folds all")],
        ..goal_text()
    });
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    goals
        .edit(work.goal, EditNumber::FIRST, new.unwrap())
        .await
        .unwrap();
    let second = work.until_running(|job| *job == Job::Plan).await;
    let mut result = serde_json::to_value(planned()).unwrap();
    result["covers"][0]["revision"] = json!(2);
    let result = serde_json::from_value(result).unwrap();
    work.hand_in(Caller::Run(second), second, result)
        .await
        .unwrap();
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("Nobody wants it"))
        .await
        .unwrap();

    let events = history(&work).await;
    let plan = |revision: u32| {
        json!({
            "covers": [{"kind": "criterion", "id": "folds", "revision": revision}],
            "repos": [REPO],
            "map_change": [],
            "blocked_by": [],
        })
    };
    let factory = || app("Factory", Some("ada"));
    assert_eq!(
        of_kinds(&events, &["planned", "went_back", "dropped"]),
        [
            (
                json!({"kind": "planned", "from": null, "to": plan(1)}),
                factory()
            ),
            (
                json!({"kind": "went_back", "from": "build", "to": "plan", "failed": false}),
                app("Geonosis", None)
            ),
            (
                json!({"kind": "planned", "from": plan(1), "to": plan(2)}),
                factory()
            ),
            (
                json!({"kind": "dropped", "from": "plan", "reason": "Nobody wants it"}),
                person("ada")
            ),
        ]
    );
}

#[sqlx::test]
async fn a_claim_names_the_app_and_its_person(pool: PgPool) {
    let bob = member(&pool, "bob").await;
    let mut work = Work::new(pool.clone()).await;
    work.until_claimable().await;
    let claims: Claims = service(&pool, Caller::Geo(bob));
    let run = claims
        .claim(&work.product, work.issue, work.main.clone(), work.now)
        .await
        .unwrap();
    let later = Moment(work.now.0.saturating_add(60));
    claims.renew(&work.product, run, later).await.unwrap();

    let events = history(&work).await;
    let renewed = of_kinds(&events, &["run_renewed"]);
    let [(change, by)] = renewed.as_slice() else {
        panic!("{renewed:?}")
    };
    assert_eq!(*by, app("geo", Some("bob")));
    assert_eq!(change["job"], "build");
    let time =
        |side: &str| OffsetDateTime::parse(change[side].as_str().unwrap(), &Rfc3339).unwrap();
    assert_eq!(
        time("from").checked_add(Duration::MINUTE).unwrap(),
        time("to")
    );
}

#[sqlx::test]
async fn pages_miss_and_repeat_nothing_while_the_issue_moves(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Prove))
        .await;
    let before = history(&work).await;

    let mut read: Vec<IssueEvent> = Vec::new();
    let mut cursor = String::new();
    loop {
        let (_, page): (_, Page<IssueEvent>) =
            get(&pool, &format!("{}?limit=3{cursor}", path(&work))).await;
        read.extend(page.items);
        work.step().await;
        let Some(next) = page.next else { break };
        cursor = format!("&cursor={next}");
    }
    read.reverse();
    assert_eq!(read, before);
    let ids: BTreeSet<_> = read.iter().map(|event| event.id).collect();
    assert_eq!(ids.len(), read.len());
    assert!(history(&work).await.len() > before.len());
}

#[sqlx::test]
async fn a_new_owner_is_there_and_who_was_asked_first(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    work.until_help_is_asked().await;
    lose_access(&pool, bob).await;
    assert_eq!(work.step().await, Step::GiveTo(work.ada));

    let (decision, question): (Uuid, String) =
        sqlx::query_as("select id, question from decision where subject = 'question'")
            .fetch_one(&pool)
            .await
            .unwrap();
    let kinds = ["asked", "reassigned", "question_reassigned"];
    let changes: Vec<_> = of_kinds(&history(&work).await, &kinds)
        .into_iter()
        .map(|(change, _)| change)
        .collect();
    assert_eq!(
        changes,
        [
            json!({
                "kind": "asked",
                "decision": decision,
                "topic": "question",
                "question": question,
                "person": "bob",
            }),
            json!({"kind": "reassigned", "from": "bob", "to": "ada"}),
            json!({
                "kind": "question_reassigned",
                "decision": decision,
                "question": question,
                "from": "bob",
                "to": "ada",
            }),
        ]
    );
}

#[sqlx::test]
async fn a_new_owner_is_asked_again_for_their_own_yes(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let (bob, carol) = (member(&pool, "bob").await, member(&pool, "carol").await);
    work.run_until(|step| *step == Step::Advance(IssueState::Prove))
        .await;
    work.give_to(bob).await;
    sqlx::query("update issue set map_owners = array[$1]")
        .bind(key(carol))
        .execute(&pool)
        .await
        .unwrap();
    work.until_asked().await;
    lose_access(&pool, bob).await;
    work.until_asked().await;

    let kinds = ["asked", "reassigned", "question_reassigned"];
    let changes: Vec<_> = of_kinds(&history(&work).await, &kinds)
        .into_iter()
        .map(|(change, _)| (change["kind"].clone(), change["person"].clone()))
        .collect();
    assert_eq!(
        changes,
        [
            (json!("asked"), json!("bob")),
            (json!("asked"), json!("carol")),
            (json!("reassigned"), Value::Null),
            (json!("asked"), json!("ada")),
        ]
    );
}

/// The page would show the end of a run and never that it was asked for.
#[sqlx::test]
async fn a_run_that_is_asked_for_during_a_read_is_not_half_there(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let mut writer = pool.begin().await.unwrap();
    sqlx::query("lock table event in access exclusive mode")
        .execute(&mut *writer)
        .await
        .unwrap();
    let read = {
        let (pool, person, path) = (pool.clone(), work.ada, path(&work));
        task::spawn(async move { get_as::<Page<IssueEvent>>(&pool, person, &path).await })
    };
    let waiting = "select exists(select from pg_locks where not granted)";
    while !sqlx::query_scalar::<_, bool>(waiting)
        .fetch_one(&pool)
        .await
        .unwrap()
    {
        task::yield_now().await;
    }
    sqlx::query(
        "with asked as (
            insert into run (product, issue_id, attempt, job, place, app_id, person_id,
                core_version, expires_at)
            select 'poggle', id, 1, 'plan', 'pod', $1, $2, '1', now() from issue
            returning id
        )
        insert into event (source, id, type, subject, time, version, data, actor_id, actor_kind)
        select 'geonosis', uuidv7()::text, type, subject, now(), 1, data, $2, 'person'
        from asked, lateral (values
            ('run.started', 'run/' || asked.id, 'null'::jsonb),
            ('issue.created', 'issue/1', jsonb_build_object('id', asked.id))
        ) fact (type, subject, data)",
    )
    .bind(Uuid::from_u128(AppId::FACTORY.get()))
    .bind(key(work.ada))
    .execute(&mut *writer)
    .await
    .unwrap();
    writer.commit().await.unwrap();
    let (_, during) = read.await.unwrap();
    assert_eq!(during.items.len(), 1);
    assert_eq!(history(&work).await.len(), 3);
}

#[sqlx::test]
async fn an_outside_event_cannot_speak_for_an_issue(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let name = |text: &str| Name::parse(text).unwrap();
    let event = Event {
        id: name("7"),
        kind: name("issue.dropped"),
        version: 1,
        product: None,
        subject: name("issue/1"),
        time: OffsetDateTime::UNIX_EPOCH,
        account: None,
        data: [].into(),
    };
    let change = Change::by_core(&pool).await.unwrap();
    let received = change.receive("github", event).unwrap();
    received.save().await.unwrap();
    assert_eq!(history(&work).await.len(), 1);
}

#[sqlx::test]
async fn a_stranger_learns_nothing_from_the_history(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let eve = enroll(&pool, "eve").await;
    let (status, hidden): (_, ErrorBody) = get_as(&pool, eve, &path(&work)).await;
    let (_, unknown): (_, ErrorBody) = get_as(&pool, eve, "/api/issues/2/history").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(
        (hidden.code, unknown.code),
        (ErrorCode::IssueNotFound, ErrorCode::IssueNotFound)
    );
    assert_eq!(hidden.message.replace('1', "2"), unknown.message);
}
