use api::errors::{ErrorBody, ErrorCode};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use kernel::ids::AppId;
use sqlx::{PgPool, types::Uuid};
use tower::ServiceExt as _;

use crate::client::{ada, key, send};

fn question(run: &str) -> Request<Body> {
    Request::post("/api/gateway/run")
        .header("geonosis-run", run)
        .body(Body::empty())
        .unwrap()
}

async fn status(pool: &PgPool, run: Uuid) -> StatusCode {
    let app = server::pods_app(pool.clone());
    let Ok(response) = app.oneshot(question(&run.to_string())).await;
    response.status()
}

/// A live check needs no issue, and it is in a pod.
async fn insert(pool: &PgPool, status: &str, minutes: i32) -> Uuid {
    sqlx::query_scalar(
        "insert into run
            (product, job, place, app_id, person_id, core_version, status, started_at, expires_at)
        values ('poggle', 'live_check', 'pod', $3, $4, '1', $1::run_status, now(),
            now() + make_interval(mins => $2)) returning id",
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
async fn a_run_at_work_may_call_a_model_until_it_ends(pool: PgPool) {
    let run = insert(&pool, "started", 5).await;
    assert_eq!(status(&pool, run).await, StatusCode::NO_CONTENT);
    sqlx::query("update run set status = 'ended', outcome = 'stopped', ended_at = now()")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(status(&pool, run).await, StatusCode::FORBIDDEN);
}

#[sqlx::test]
async fn a_run_may_call_a_model_before_core_knows_that_it_started(pool: PgPool) {
    let run = insert(&pool, "asked", 5).await;
    assert_eq!(status(&pool, run).await, StatusCode::NO_CONTENT);
}

#[sqlx::test]
async fn a_run_past_its_time_may_not(pool: PgPool) {
    let run = insert(&pool, "started", -1).await;
    assert_eq!(status(&pool, run).await, StatusCode::FORBIDDEN);
}

#[sqlx::test]
async fn a_run_may_not_when_its_person_lost_the_product(pool: PgPool) {
    let run = insert(&pool, "started", 5).await;
    sqlx::query("update person set is_admin = false")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(status(&pool, run).await, StatusCode::FORBIDDEN);
}

#[sqlx::test]
async fn an_unknown_run_gets_the_answer_of_one_that_ended(pool: PgPool) {
    let request = question(&Uuid::nil().to_string());
    let (status, error): (_, ErrorBody) = send(server::pods_app(pool), request).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(error.code, ErrorCode::NotAllowed);
}

#[sqlx::test]
async fn a_question_without_a_run_is_a_wrong_request(pool: PgPool) {
    let (status, error): (_, ErrorBody) = send(server::pods_app(pool), question("run-1")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error.code, ErrorCode::InvalidRequest);
}

#[sqlx::test]
async fn it_does_not_exist_for_people(pool: PgPool) {
    let person = ada(&pool).await;
    let app = server::people_app(pool, person);
    let (status, error): (_, ErrorBody) = send(app, question(&Uuid::nil().to_string())).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(error.code, ErrorCode::UnknownPath);
}
