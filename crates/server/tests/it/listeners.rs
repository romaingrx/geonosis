use std::{future::pending, sync::Arc};

use api::errors::{ErrorBody, ErrorCode};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use serde_json::json;
use server::{ForPods, Listeners, products::Products};
use sqlx::PgPool;
use tokio::{
    io::{AsyncReadExt as _, AsyncWriteExt as _},
    net::{TcpListener, TcpStream},
};

use crate::{
    client::{ada, json_post, send},
    tokens::{Known, pods_app},
};

#[sqlx::test]
async fn what_is_made_for_people_does_not_exist_for_pods(pool: PgPool) {
    let body = json!({"product": "poggle", "title": "Fold constants"});
    let request = json_post("/api/issues", &body);
    let (status, error): (_, ErrorBody) = send(pods_app(pool), request).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(error.code, ErrorCode::UnknownPath);
}

#[sqlx::test]
async fn an_unknown_page_gives_the_usual_error_on_both_sides(pool: PgPool) {
    let person = ada(&pool).await;
    for app in [server::people_app(pool.clone(), person), pods_app(pool)] {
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
        people: listen().await,
        pods: Some(ForPods {
            listener: listen().await,
            tokens: Arc::new(Known::default()),
            products: Products::default(),
        }),
    };
    let people = listeners.people.local_addr().unwrap();
    let pods = listeners
        .pods
        .as_ref()
        .unwrap()
        .listener
        .local_addr()
        .unwrap();
    let person = ada(&pool).await;
    let serving = tokio::spawn(server::serve(listeners, pool, person, pending()));
    for (address, status) in [(people, "HTTP/1.1 200"), (pods, "HTTP/1.1 404")] {
        let mut stream = TcpStream::connect(address).await.unwrap();
        let request = "GET /api/issues HTTP/1.1\r\nhost: geonosis\r\nconnection: close\r\n\r\n";
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).await.unwrap();
        assert!(answer.starts_with(status), "{answer}");
    }
    serving.abort();
}
