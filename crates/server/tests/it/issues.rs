use api::{
    errors::{ErrorBody, ErrorCode},
    issues::{Issue, IssueState},
};
use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode, header::CONTENT_TYPE},
};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt as _;

async fn send<T: DeserializeOwned>(pool: &PgPool, request: Request<Body>) -> (StatusCode, T) {
    let Ok(response) = server::app(pool.clone()).oneshot(request).await;
    let status = response.status();
    let body = to_bytes(response.into_body(), 4096).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap())
}

async fn get<T: DeserializeOwned>(pool: &PgPool, path: &str) -> (StatusCode, T) {
    send(pool, Request::get(path).body(Body::empty()).unwrap()).await
}

async fn create<T: DeserializeOwned>(pool: &PgPool, body: &Value) -> (StatusCode, T) {
    let request = Request::post("/api/issues")
        .header(CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    send(pool, request).await
}

async fn count(pool: &PgPool) -> i64 {
    sqlx::query_scalar("select count(*) from issue")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn a_created_issue_can_be_read_again(pool: PgPool) {
    let (status, created): (_, Issue) = create(&pool, &json!({"title": " Fold constants "})).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created.title, "Fold constants");
    assert_eq!(created.state, IssueState::Plan);

    let (found_status, found): (_, Issue) =
        get(&pool, &format!("/api/issues/{}", created.number)).await;
    assert_eq!(found_status, StatusCode::OK);
    assert_eq!(found, created);
}

#[sqlx::test]
async fn each_issue_gets_its_own_number(pool: PgPool) {
    let (_, first): (_, Issue) = create(&pool, &json!({"title": "First"})).await;
    let (_, second): (_, Issue) = create(&pool, &json!({"title": "Second"})).await;
    assert_ne!(first.number, second.number);
}

#[sqlx::test]
async fn every_state_can_be_read(pool: PgPool) {
    for (name, state) in [
        ("plan", IssueState::Plan),
        ("build", IssueState::Build),
        ("prove", IssueState::Prove),
        ("ship", IssueState::Ship),
        ("closed", IssueState::Closed),
    ] {
        let number: i32 = sqlx::query_scalar(
            "insert into issue (title, state) values ('Any', $1::text::issue_state) returning number",
        )
        .bind(name)
        .fetch_one(&pool)
        .await
        .unwrap();
        let (_, issue): (_, Issue) = get(&pool, &format!("/api/issues/{number}")).await;
        assert_eq!(issue.state, state);
    }
}

#[sqlx::test]
async fn an_unknown_issue_is_not_found(pool: PgPool) {
    let (status, error): (_, ErrorBody) = get(&pool, "/api/issues/1").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(error.code, ErrorCode::IssueNotFound);
}

#[sqlx::test]
async fn a_number_that_is_not_one_is_an_invalid_request(pool: PgPool) {
    for number in ["one", "99999999999"] {
        let (status, error): (_, ErrorBody) = get(&pool, &format!("/api/issues/{number}")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::InvalidRequest);
    }
}

#[sqlx::test]
async fn a_wrong_path_or_method_gets_an_error_body(pool: PgPool) {
    for (path, wanted_status, wanted_code) in [
        (
            "/api/nothing",
            StatusCode::NOT_FOUND,
            ErrorCode::UnknownPath,
        ),
        (
            "/api/issues",
            StatusCode::METHOD_NOT_ALLOWED,
            ErrorCode::MethodNotAllowed,
        ),
    ] {
        let (status, error): (_, ErrorBody) = get(&pool, path).await;
        assert_eq!(status, wanted_status);
        assert_eq!(error.code, wanted_code);
    }
}

#[sqlx::test]
async fn an_invalid_title_creates_nothing(pool: PgPool) {
    for title in ["  ", "a\0b", &"a".repeat(201)] {
        let (status, error): (_, ErrorBody) = create(&pool, &json!({"title": title})).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::InvalidTitle);
    }
    assert_eq!(count(&pool).await, 0);
}

#[sqlx::test]
async fn a_body_with_an_unknown_field_creates_nothing(pool: PgPool) {
    let body = json!({"title": "Fold constants", "state": "closed"});
    let (status, error): (_, ErrorBody) = create(&pool, &body).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error.code, ErrorCode::InvalidRequest);
    assert_eq!(count(&pool).await, 0);
}

#[sqlx::test]
async fn a_database_failure_does_not_reach_the_caller(pool: PgPool) {
    sqlx::query("drop table issue")
        .execute(&pool)
        .await
        .unwrap();
    let (status, error): (_, ErrorBody) = get(&pool, "/api/issues/1").await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(error.code, ErrorCode::Internal);
    assert_eq!(error.message, "the server failed");
}
