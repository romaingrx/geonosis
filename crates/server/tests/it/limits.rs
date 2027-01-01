use api::errors::{ErrorBody, ErrorCode};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use server::{
    authentication::SignIn,
    people::{self, EnrollError, Login},
};
use sqlx::{PgPool, Postgres, Transaction};
use tokio::{
    io::{AsyncReadExt as _, AsyncWriteExt as _},
    net::{TcpListener, TcpStream},
    time::{Duration, advance, pause, resume, timeout},
};

use crate::client::{ada, send};

/// Every query on the locked table waits until this transaction ends.
pub(crate) async fn run_lock(pool: &PgPool, lock: &'static str) -> Transaction<'static, Postgres> {
    let mut transaction = pool.begin().await.unwrap();
    sqlx::raw_sql(lock)
        .execute(&mut *transaction)
        .await
        .unwrap();
    transaction
}

pub(crate) async fn until_a_query_waits(pool: &PgPool) {
    let waiting = async {
        while !sqlx::query_scalar::<_, bool>(
            "select exists (select from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock')",
        )
        .fetch_one(pool)
        .await
        .unwrap()
        {}
    };
    timeout(Duration::from_secs(10), waiting).await.unwrap();
}

#[sqlx::test]
async fn a_query_that_never_ends_fails_the_request(pool: PgPool) {
    let blocked = run_lock(&pool, "lock table issue").await;
    let app = server::people_app(pool.clone(), SignIn::Off(ada(&pool).await));
    let request = Request::get("/api/issues").body(Body::empty()).unwrap();
    let answer = tokio::spawn(send(app, request));
    until_a_query_waits(&pool).await;

    pause();
    let answer = timeout(Duration::from_mins(1), answer).await;
    resume();

    let (status, error): (_, ErrorBody) = answer.unwrap().unwrap();
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(error.code, ErrorCode::Internal);
    blocked.rollback().await.unwrap();
}

#[sqlx::test]
async fn a_start_that_cannot_save_the_person_fails(pool: PgPool) {
    let blocked = run_lock(&pool, "lock table person").await;
    let saving = tokio::spawn({
        let pool = pool.clone();
        async move { people::enroll(&pool, &Login::parse("ada").unwrap()).await }
    });
    until_a_query_waits(&pool).await;

    pause();
    let result = timeout(Duration::from_mins(1), saving).await;
    resume();

    let error = result.unwrap().unwrap().unwrap_err();
    assert!(matches!(error, EnrollError::Silent(_)), "{error}");
    blocked.rollback().await.unwrap();
}

#[sqlx::test]
async fn a_body_that_never_arrives_is_refused(pool: PgPool) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut stream = TcpStream::connect(listener.local_addr().unwrap())
        .await
        .unwrap();
    let app = server::people_app(pool.clone(), SignIn::Off(ada(&pool).await));
    let serving = tokio::spawn(axum::serve(listener, app).into_future());

    let head = "POST /api/issues HTTP/1.1\r\nhost: localhost\r\ncontent-length: 9\r\n\
        content-type: application/json\r\nexpect: 100-continue\r\n\r\n";
    stream.write_all(head.as_bytes()).await.unwrap();
    // The server sends this when it starts to wait for the body.
    let mut waiting = [0; "HTTP/1.1 100 Continue\r\n\r\n".len()];
    stream.read_exact(&mut waiting).await.unwrap();

    pause();
    // Later than the limit of a body, and before the one of the whole request.
    advance(Duration::from_secs(6)).await;
    resume();

    let mut answer = String::new();
    timeout(Duration::from_secs(5), stream.read_to_string(&mut answer))
        .await
        .unwrap()
        .unwrap();
    assert!(answer.starts_with("HTTP/1.1 400"), "{answer}");
    let error = r#"{"code":"invalid_request","message":"the body did not arrive in time"}"#;
    assert!(answer.ends_with(error), "{answer}");
    serving.abort();
}
