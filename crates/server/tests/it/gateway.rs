use api::errors::{ErrorBody, ErrorCode};
use axum::{
    body::Body,
    http::{Request, StatusCode, header::AUTHORIZATION},
};
use kernel::{
    ids::{AppId, RunId},
    runs::Job,
};
use server::products::Products;
use sqlx::{PgPool, types::Uuid};
use tower::ServiceExt as _;

use crate::{
    client::{ada, key, people_app, send},
    tokens::{Known, OF_CORE, OF_THE_GATEWAY, pods_app_with},
    work::{Work, setup},
};

fn question(token: &str) -> Request<Body> {
    Request::post("/api/gateway/run")
        .header(AUTHORIZATION, format!("Bearer {token}"))
        .body(Body::empty())
        .unwrap()
}

fn known(run: Uuid) -> Known {
    Known::of(RunId::new(run.as_u128()))
}

/// The run, the provider and the model that core tells the gateway.
async fn allowed(pool: &PgPool, run: Uuid) -> [String; 3] {
    let app = pods_app_with(pool.clone(), known(run), Products::default());
    let Ok(response) = app.oneshot(question(OF_THE_GATEWAY)).await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    ["geonosis-run", "geonosis-provider", "geonosis-model"]
        .map(|name| response.headers()[name].to_str().unwrap().to_owned())
}

async fn assert_refused(pool: &PgPool, run: Uuid) {
    let app = pods_app_with(pool.clone(), known(run), Products::default());
    let (status, error): (_, ErrorBody) = send(app, question(OF_THE_GATEWAY)).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(error.code, ErrorCode::NotAllowed);
}

async fn assert_allowed(pool: &PgPool, run: Uuid) {
    let expected = [&run.to_string(), "anthropic", "claude-asked"];
    assert_eq!(allowed(pool, run).await, expected);
}

/// A live check needs no issue, and it is in a pod.
async fn insert(pool: &PgPool, status: &str, minutes: i32) -> Uuid {
    sqlx::query_scalar(
        "insert into run
            (product, job, place, app_id, person_id, core_version, status, started_at, expires_at,
             harness, provider, model_asked)
        values ('poggle', 'live_check', 'pod', $3, $4, '1', $1::run_status, now(),
            now() + make_interval(mins => $2), 'claude-code', 'anthropic', 'claude-asked')
        returning id",
    )
    .bind(status)
    .bind(minutes)
    .bind(Uuid::from_u128(AppId::CORE.get()))
    .bind(key(ada(pool).await))
    .fetch_one(pool)
    .await
    .unwrap()
}

#[sqlx::test]
async fn a_run_at_work_may_call_its_model_until_it_ends(pool: PgPool) {
    let run = insert(&pool, "started", 5).await;
    assert_allowed(&pool, run).await;
    sqlx::query("update run set status = 'ended', outcome = 'stopped', ended_at = now()")
        .execute(&pool)
        .await
        .unwrap();
    assert_refused(&pool, run).await;
}

#[sqlx::test]
async fn a_run_may_call_a_model_before_core_knows_that_it_started(pool: PgPool) {
    let run = insert(&pool, "asked", 5).await;
    assert_allowed(&pool, run).await;
}

#[sqlx::test]
async fn a_run_past_its_time_may_not(pool: PgPool) {
    let run = insert(&pool, "started", -1).await;
    assert_refused(&pool, run).await;
}

#[sqlx::test]
async fn a_run_may_not_when_its_person_lost_the_product(pool: PgPool) {
    let run = insert(&pool, "started", 5).await;
    sqlx::query("update person set is_admin = false")
        .execute(&pool)
        .await
        .unwrap();
    assert_refused(&pool, run).await;
}

#[sqlx::test]
async fn a_run_that_does_not_exist_gets_the_answer_of_one_that_ended(pool: PgPool) {
    assert_refused(&pool, Uuid::nil()).await;
}

#[sqlx::test]
async fn a_run_keeps_the_agent_that_it_was_asked_with(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let plan = work.until_running(|job| *job == Job::Plan).await;
    let mut newer = setup();
    "claude-newer".clone_into(&mut newer.agents.planner.agent.model);
    work.save_setup(&newer).await;
    let [_, _, model] = allowed(&pool, Uuid::from_u128(plan.get())).await;
    assert_eq!(model, "claude-planner");
}

#[sqlx::test]
async fn a_run_without_an_agent_may_call_no_model(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let tries = |job: &Job| matches!(job, Job::TryChecks { .. });
    let run = work.until_running(tries).await;
    assert_refused(&pool, Uuid::from_u128(run.get())).await;
}

#[sqlx::test]
async fn only_a_token_for_the_gateway_says_who_asks(pool: PgPool) {
    let run = insert(&pool, "started", 5).await;
    let nobody = Request::post("/api/gateway/run").body(Body::empty());
    for request in [
        question(OF_CORE),
        question("of-nobody"),
        question(""),
        nobody.unwrap(),
    ] {
        let app = pods_app_with(pool.clone(), known(run), Products::default());
        let (status, error): (_, ErrorBody) = send(app, request).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(error.code, ErrorCode::UnknownToken);
    }
}

#[sqlx::test]
async fn a_cluster_that_is_down_does_not_make_a_token_wrong(pool: PgPool) {
    let run = insert(&pool, "started", 5).await;
    let known = Known {
        is_down: true,
        ..known(run)
    };
    let app = pods_app_with(pool, known, Products::default());
    let (status, error): (_, ErrorBody) = send(app, question(OF_THE_GATEWAY)).await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(error.code, ErrorCode::Internal);
}

#[sqlx::test]
async fn it_does_not_exist_for_people(pool: PgPool) {
    let person = ada(&pool).await;
    let app = people_app(pool, person);
    let (status, error): (_, ErrorBody) = send(app, question(OF_THE_GATEWAY)).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(error.code, ErrorCode::UnknownPath);
}
