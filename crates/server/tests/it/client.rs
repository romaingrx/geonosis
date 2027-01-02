//! Requests to the API, as the web page sends them. Each answer must match the contract.

use api::errors::{ErrorBody, ErrorCode};
use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode, header::CONTENT_TYPE},
};
use kernel::ids::PersonId;
use serde::de::DeserializeOwned;
use serde_json::Value;
use server::{
    authentication::SignIn,
    github::GitHub,
    people::{self, Account, Login, System},
    signals::Signals,
};
use sqlx::{PgPool, types::Uuid};
use tower::ServiceExt as _;

use crate::{contract, conversations::conversations};

pub(crate) async fn ada(pool: &PgPool) -> PersonId {
    let ada = enroll(pool, "ada").await;
    people::make_only_admin(pool, ada).await.unwrap();
    ada
}

/// The id as Postgres knows it.
pub(crate) const fn key(person: PersonId) -> Uuid {
    Uuid::from_u128(person.get())
}

pub(crate) async fn enroll(pool: &PgPool, login: &str) -> PersonId {
    let login = Login::parse(login).unwrap();
    people::enroll(pool, &login).await.unwrap()
}

pub(crate) fn on_github(id: &str) -> Account {
    Account {
        system: System::Github,
        id: id.to_owned(),
    }
}

/// A person who sees only the product `poggle`.
pub(crate) async fn member(pool: &PgPool, login: &str) -> PersonId {
    let person = enroll(pool, login).await;
    sqlx::query(
        "insert into member (person_id, product) values ($1, 'poggle') on conflict do nothing",
    )
    .bind(key(person))
    .execute(pool)
    .await
    .unwrap();
    person
}

pub(crate) async fn lose_access(pool: &PgPool, person: PersonId) {
    sqlx::query("delete from member where person_id = $1")
        .bind(key(person))
        .execute(pool)
        .await
        .unwrap();
}

pub(crate) async fn send<T: DeserializeOwned>(
    app: Router,
    request: Request<Body>,
) -> (StatusCode, T) {
    let method = request.method().clone();
    let path = request.uri().path().to_owned();
    let Ok(response) = app.oneshot(request).await;
    let status = response.status();
    let bytes = to_bytes(response.into_body(), 1 << 24).await.unwrap();
    let body: Value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap()
    };
    contract::assert_matches(&method, &path, status, &body);
    (status, serde_json::from_value(body).unwrap())
}

/// The side for people, as this person sees it, without a repo on GitHub.
pub(crate) fn people_app(pool: PgPool, person: PersonId) -> Router {
    server::people_app(
        pool,
        SignIn::Off(person),
        GitHub::default(),
        conversations(),
        Signals::default(),
    )
}

pub(crate) async fn get<T: DeserializeOwned>(pool: &PgPool, path: &str) -> (StatusCode, T) {
    get_as(pool, ada(pool).await, path).await
}

pub(crate) async fn get_as<T: DeserializeOwned>(
    pool: &PgPool,
    person: PersonId,
    path: &str,
) -> (StatusCode, T) {
    let app = people_app(pool.clone(), person);
    send(app, Request::get(path).body(Body::empty()).unwrap()).await
}

pub(crate) async fn answer(
    pool: &PgPool,
    decision: Uuid,
    body: &Value,
) -> (StatusCode, Option<ErrorCode>) {
    let path = format!("/api/decisions/{decision}/answer");
    let (status, error): (_, Option<ErrorBody>) = post(pool, &path, body).await;
    (status, error.map(|error| error.code))
}

pub(crate) async fn post<T: DeserializeOwned>(
    pool: &PgPool,
    path: &str,
    body: &Value,
) -> (StatusCode, T) {
    post_as(pool, ada(pool).await, path, body).await
}

pub(crate) async fn post_as<T: DeserializeOwned>(
    pool: &PgPool,
    person: PersonId,
    path: &str,
    body: &Value,
) -> (StatusCode, T) {
    let app = people_app(pool.clone(), person);
    send(app, json_post(path, body)).await
}

pub(crate) fn json_post(path: &str, body: &Value) -> Request<Body> {
    Request::post(path)
        .header(CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_string()))
        .unwrap()
}
