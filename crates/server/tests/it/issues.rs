use api::issues::{Issue, IssueState};
use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode, Uri},
    response::Response,
};
use tower::ServiceExt;

async fn get(path: &'static str) -> Response {
    let mut request = Request::new(Body::empty());
    *request.uri_mut() = Uri::from_static(path);
    let Ok(response) = server::app().oneshot(request).await;
    response
}

#[tokio::test]
async fn shows_an_issue() {
    let response = get("/issues/1").await;
    assert_eq!(response.status(), StatusCode::OK);

    let body = to_bytes(response.into_body(), 1024).await.unwrap();
    let issue: Issue = serde_json::from_slice(&body).unwrap();
    assert_eq!(issue.number, 1);
    assert_eq!(issue.state, IssueState::Plan);
}

#[tokio::test]
async fn an_unknown_issue_is_not_found() {
    assert_eq!(get("/issues/2").await.status(), StatusCode::NOT_FOUND);
}
