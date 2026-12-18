//! Helpers for HTTP tests: build requests and send them to the router.

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use axum::response::Response;
use http_body_util::BodyExt;
use tower::ServiceExt;

use crate::{AppState, DEFAULT_ALLOWED_ORIGINS, router, router_with};

/// Multipart boundary used by [`multipart_body`].
pub(crate) const BOUNDARY: &str = "cv-test-boundary";

/// The router as the server runs it with default settings.
pub(crate) fn test_router() -> Router {
    router(DEFAULT_ALLOWED_ORIGINS).expect("default origins are valid")
}

/// Sends one request through a fresh router.
pub(crate) async fn send(request: Request<Body>) -> Response {
    test_router()
        .oneshot(request)
        .await
        .expect("router responds")
}

/// A multipart form body with one file field.
pub(crate) fn multipart_body(field: &str, filename: &str, content: &[u8]) -> Vec<u8> {
    let mut body = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"{field}\"; \
         filename=\"{filename}\"\r\nContent-Type: application/pdf\r\n\r\n"
    )
    .into_bytes();
    body.extend_from_slice(content);
    body.extend_from_slice(format!("\r\n--{BOUNDARY}--\r\n").as_bytes());
    body
}

/// Posts a multipart body to `/api/pdf/parse`; returns status and JSON body.
pub(crate) async fn post_upload(body: Vec<u8>) -> (StatusCode, serde_json::Value) {
    post_upload_to("/api/pdf/parse", body).await
}

/// Posts a multipart body to `path`; returns status and JSON body.
pub(crate) async fn post_upload_to(path: &str, body: Vec<u8>) -> (StatusCode, serde_json::Value) {
    post_upload_with(AppState::without_ai(), path, body).await
}

/// The `Access-Control-Allow-Origin` value of a response, if any.
pub(crate) fn allow_origin(response: &Response) -> Option<&str> {
    response
        .headers()
        .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
        .and_then(|value| value.to_str().ok())
}

/// Posts a multipart body to `path` on a router with `state`; returns status
/// and JSON body.
pub(crate) async fn post_upload_with(
    state: AppState,
    path: &str,
    body: Vec<u8>,
) -> (StatusCode, serde_json::Value) {
    let app = router_with(DEFAULT_ALLOWED_ORIGINS, state).expect("default origins are valid");
    let request = Request::post(path)
        .header(
            header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={BOUNDARY}"),
        )
        .body(Body::from(body))
        .expect("request builds");
    let response = app.oneshot(request).await.expect("router responds");
    let status = response.status();
    let bytes = response
        .into_body()
        .collect()
        .await
        .expect("body reads")
        .to_bytes();
    let json = serde_json::from_slice(&bytes).expect("response is JSON");
    (status, json)
}
