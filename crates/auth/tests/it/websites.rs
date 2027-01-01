use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
    response::IntoResponse as _,
    routing::get,
};
use tower::ServiceExt as _;

#[tokio::test]
async fn only_the_own_page_can_write() {
    let app = Router::new()
        .route("/", get(StatusCode::OK).post(StatusCode::OK))
        .layer(auth::refuse_foreign_pages(|| {
            StatusCode::IM_A_TEAPOT.into_response()
        }));
    let send = async |method: &str, site: &str| {
        let request = Request::builder()
            .method(method)
            .uri("/")
            .header("sec-fetch-site", site)
            .body(Body::empty())
            .unwrap();
        let Ok(response) = app.clone().oneshot(request).await;
        response.status()
    };
    assert_eq!(send("POST", "same-origin").await, StatusCode::OK);
    assert_eq!(send("POST", "same-site").await, StatusCode::IM_A_TEAPOT);
    assert_eq!(send("POST", "cross-site").await, StatusCode::IM_A_TEAPOT);
    assert_eq!(send("GET", "cross-site").await, StatusCode::OK);
}
