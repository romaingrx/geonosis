use std::{future::pending, sync::Arc};

use api::errors::{ErrorBody, ErrorCode};
use axum::{
    body::Body,
    http::{HeaderValue, Request, StatusCode, header::HOST},
};
use serde_json::{Value, json};
use server::{
    ForPeople, ForPods, Listeners, authentication::SignIn, github::GitHub, products::Products,
};
use sqlx::{PgPool, types::Uuid};
use tokio::{
    io::{AsyncReadExt as _, AsyncWriteExt as _},
    net::{TcpListener, TcpStream},
};

use crate::{
    client::{ada, json_post, people_app, send},
    conversations::conversations,
    tokens::{Known, ProductAt, pods_app},
};

#[sqlx::test]
async fn what_is_made_for_people_does_not_exist_for_pods(pool: PgPool) {
    let body = json!({"product": "poggle", "title": "Fold constants"});
    let answer = format!("/api/decisions/{}/answer", Uuid::nil());
    let resolve = format!("/api/comments/{}/resolve", Uuid::nil());
    let write = format!("/api/runs/{}/messages", Uuid::nil());
    for path in [
        "/api/issues",
        "/api/issues/1/code",
        &answer,
        "/api/issues/1/comments",
        &resolve,
        &write,
    ] {
        let request = json_post(path, &body);
        let (status, error): (_, ErrorBody) = send(pods_app(pool.clone()), request).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{path}");
        assert_eq!(error.code, ErrorCode::UnknownPath, "{path}");
    }
}

#[sqlx::test]
async fn people_are_served_only_at_localhost_or_an_ip_address(pool: PgPool) {
    let app = people_app(pool.clone(), ada(&pool).await);
    let body = json!({"product": "poggle", "title": "Fold constants"});
    let requests = || {
        let read = Request::get("/api/issues").body(Body::empty()).unwrap();
        [read, json_post("/api/issues", &body)]
    };
    let status = async |mut request: Request<Body>, host: &str| {
        let host = HeaderValue::from_str(host).unwrap();
        request.headers_mut().insert(HOST, host);
        send::<Value>(app.clone(), request).await.0
    };
    for host in [
        "localhost:4000",
        "LocalHost",
        "127.0.0.1:4000",
        "[::1]:4000",
    ] {
        let [read, write] = requests();
        assert_eq!(status(read, host).await, StatusCode::OK, "{host}");
        assert_eq!(status(write, host).await, StatusCode::CREATED, "{host}");
    }
    for host in [
        "evil.example:4000",
        "localhost.evil.example",
        "127.0.0.1.evil.example",
        "",
    ] {
        for request in requests() {
            assert_eq!(
                status(request, host).await,
                StatusCode::BAD_REQUEST,
                "{host}"
            );
        }
    }
    let foreign = Request::get("http://evil.example/api/issues");
    let foreign = foreign.body(Body::empty()).unwrap();
    assert_eq!(status(foreign, "localhost").await, StatusCode::BAD_REQUEST);
    let issues: i64 = sqlx::query_scalar("select count(*) from issue")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(issues, 4);
}

#[sqlx::test]
async fn an_unknown_page_gives_the_usual_error_on_both_sides(pool: PgPool) {
    let person = ada(&pool).await;
    for app in [people_app(pool.clone(), person), pods_app(pool)] {
        for path in ["/", "/api", "/api/", "/unknown"] {
            let request = Request::get(path).body(Body::empty()).unwrap();
            let (status, error): (_, ErrorBody) = send(app.clone(), request).await;
            assert_eq!(status, StatusCode::NOT_FOUND, "{path}");
            assert_eq!(error.code, ErrorCode::UnknownPath, "{path}");
        }
    }
}

#[sqlx::test]
async fn each_address_serves_its_own_side(pool: PgPool) {
    let listen = async || TcpListener::bind("127.0.0.1:0").await.unwrap();
    let listeners = Listeners {
        people: ForPeople {
            listener: listen().await,
            sign_in: SignIn::Off(ada(&pool).await),
            github: GitHub::default(),
        },
        pods: Some(ForPods {
            listener: listen().await,
            tokens: Arc::new(Known::default()),
            product_pods: Arc::new(ProductAt(None)),
            products: Products::default(),
            github: GitHub::default(),
        }),
    };
    let people = listeners.people.listener.local_addr().unwrap();
    let pods = listeners
        .pods
        .as_ref()
        .unwrap()
        .listener
        .local_addr()
        .unwrap();
    let serving = tokio::spawn(server::serve(listeners, pool, conversations(), pending()));
    for (address, status) in [(people, "HTTP/1.1 200"), (pods, "HTTP/1.1 404")] {
        let mut stream = TcpStream::connect(address).await.unwrap();
        let request = "GET /api/issues HTTP/1.1\r\nhost: localhost\r\nconnection: close\r\n\r\n";
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).await.unwrap();
        assert!(answer.starts_with(status), "{answer}");
    }
    serving.abort();
}
