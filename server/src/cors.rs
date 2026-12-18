//! Which browser origins may call the API (CORS).
//!
//! Requests from other origins still reach the server, but the browser
//! hides the response from the page.

use std::time::Duration;

use axum::http::{HeaderValue, Method, header};
use thiserror::Error;
use tower_http::cors::{AllowOrigin, CorsLayer};

/// Origins allowed by default: the frontend's Vite dev server (5173) and
/// `vite preview` (4173), on both `localhost` and `127.0.0.1`.
pub const DEFAULT_ALLOWED_ORIGINS: &[&str] = &[
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
];

/// How long browsers may cache a CORS preflight answer.
const PREFLIGHT_MAX_AGE: Duration = Duration::from_secs(60 * 60);

/// An origin that is not of the form `scheme://host[:port]`.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("invalid CORS origin `{0}`: expected `scheme://host[:port]`, e.g. http://localhost:5173")]
pub struct InvalidOrigin(pub String);

/// Builds the CORS layer that allows exactly `allowed_origins`.
pub(crate) fn layer<S: AsRef<str>>(allowed_origins: &[S]) -> Result<CorsLayer, InvalidOrigin> {
    let origins = allowed_origins
        .iter()
        .map(|origin| parse_origin(origin.as_ref()))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::POST])
        .allow_headers([header::CONTENT_TYPE])
        .max_age(PREFLIGHT_MAX_AGE))
}

/// Splits a comma-separated origin list (as given in an environment
/// variable), trimming spaces and skipping empty entries.
pub fn split_origin_list(list: &str) -> Vec<&str> {
    list.split(',')
        .map(str::trim)
        .filter(|origin| !origin.is_empty())
        .collect()
}

/// Checks that `origin` is exactly `scheme://host[:port]`, the form browsers
/// send in the `Origin` header, and converts it to a header value.
fn parse_origin(origin: &str) -> Result<HeaderValue, InvalidOrigin> {
    let invalid = || InvalidOrigin(origin.to_string());
    let (scheme, authority) = origin.split_once("://").ok_or_else(invalid)?;
    let scheme_ok = !scheme.is_empty()
        && scheme
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));
    let authority_ok = !authority.is_empty()
        && !authority.starts_with(':')
        && !authority.contains(['/', '?', '#', '*', '@', ' ']);
    if !scheme_ok || !authority_ok {
        return Err(invalid());
    }
    HeaderValue::from_str(origin).map_err(|_| invalid())
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode, header};
    use cv_core::test_support::build_pdf;

    use super::*;
    use crate::router;
    use crate::test_util::{BOUNDARY, allow_origin, multipart_body, send};

    #[tokio::test]
    async fn answers_preflight_from_frontend_origin() {
        let request = Request::options("/api/pdf/parse")
            .header(header::ORIGIN, "http://localhost:5173")
            .header(header::ACCESS_CONTROL_REQUEST_METHOD, "POST")
            .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "content-type")
            .body(Body::empty())
            .expect("request builds");

        let response = send(request).await;

        assert!(response.status().is_success());
        assert_eq!(allow_origin(&response), Some("http://localhost:5173"));
        let methods = response
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_METHODS)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default();
        assert!(methods.contains("POST"), "allow-methods was `{methods}`");
    }

    #[tokio::test]
    async fn upload_response_carries_cors_header_for_allowed_origin() {
        let pdf = build_pdf(&[&["Jane Example"]]);
        let request = Request::post("/api/pdf/parse")
            .header(header::ORIGIN, "http://127.0.0.1:5173")
            .header(
                header::CONTENT_TYPE,
                format!("multipart/form-data; boundary={BOUNDARY}"),
            )
            .body(Body::from(multipart_body("file", "cv.pdf", &pdf)))
            .expect("request builds");

        let response = send(request).await;

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(allow_origin(&response), Some("http://127.0.0.1:5173"));
    }

    #[tokio::test]
    async fn other_origins_get_no_cors_header() {
        let request = Request::options("/api/pdf/parse")
            .header(header::ORIGIN, "https://evil.example")
            .header(header::ACCESS_CONTROL_REQUEST_METHOD, "POST")
            .body(Body::empty())
            .expect("request builds");

        let response = send(request).await;

        assert_eq!(allow_origin(&response), None);
    }

    #[test]
    fn accepts_well_formed_origins() {
        for origin in [
            "http://localhost:5173",
            "https://app.example.com",
            "tauri://localhost",
            "http://[::1]:8080",
        ] {
            assert!(parse_origin(origin).is_ok(), "{origin} should be valid");
        }
    }

    #[test]
    fn rejects_malformed_origins() {
        for origin in [
            "localhost:5173",
            "http://localhost:5173/",
            "http://localhost:5173/app",
            "*",
            "http://*.example.com",
            "http://",
            "://localhost",
            "http://:5173",
        ] {
            assert_eq!(
                parse_origin(origin),
                Err(InvalidOrigin(origin.to_string())),
                "{origin} should be invalid"
            );
        }
        assert!(router(&["http://localhost:5173", "nope"]).is_err());
    }

    #[test]
    fn splits_origin_list_from_env() {
        assert_eq!(
            split_origin_list(" http://a:1 ,,http://b:2 , "),
            vec!["http://a:1", "http://b:2"]
        );
        assert!(split_origin_list("").is_empty());
    }
}
