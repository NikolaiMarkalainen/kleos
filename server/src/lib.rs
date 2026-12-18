//! HTTP API for CV Adjuster.
//!
//! Exposes the UI-free core library (`cv_core`) to the React frontend as
//! JSON over HTTP. All product logic lives in the core; this crate only
//! handles HTTP concerns: routing, uploads, limits, CORS and error responses.
//!
//! Endpoints:
//! - `POST /api/pdf/parse`: see [`pdf`].
//! - `POST /api/cv/sections`: see [`cv`].

pub mod cors;
pub mod cv;
pub mod error;
pub mod pdf;

#[cfg(test)]
mod test_util;

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::routing::post;

pub use cors::{DEFAULT_ALLOWED_ORIGINS, InvalidOrigin, split_origin_list};
pub use error::{ErrorBody, ErrorDetail};

/// Largest accepted request body. CVs are small; this leaves room for
/// embedded fonts.
pub const MAX_UPLOAD_BYTES: usize = 10 * 1024 * 1024;

/// Builds the API router; browsers may call it from `allowed_origins`.
///
/// # Errors
/// Returns [`InvalidOrigin`] for the first origin that is not of the form
/// `scheme://host[:port]` (no path, no trailing slash, no wildcard).
pub fn router<S: AsRef<str>>(allowed_origins: &[S]) -> Result<Router, InvalidOrigin> {
    let cors = cors::layer(allowed_origins)?;
    Ok(Router::new()
        .route("/api/pdf/parse", post(pdf::parse_upload))
        .route("/api/cv/sections", post(cv::sections_upload))
        .layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES))
        .layer(cors))
}
