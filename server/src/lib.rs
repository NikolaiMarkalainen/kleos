//! HTTP API for CV Adjuster.
//!
//! Exposes the UI-free core library (`cv_core`) to the React frontend as
//! JSON over HTTP. All product logic lives in the core; this crate only
//! handles HTTP concerns: routing, uploads, limits, CORS and error responses.
//!
//! Endpoints:
//! - `POST /api/pdf/parse`: see [`pdf`].
//! - `POST /api/cv/sections`: see [`cv`].
//! - `POST /api/cv/extract`: see [`extract`] (AI; limited per IP address).
//! - `POST /api/cv/improve`: see [`improve`] (AI; limited per IP address).
//! - `POST /api/cv/tailor`: see [`tailor`] (AI; limited per IP address).
//! - `POST /api/cv/trends`: see [`trends`] (AI; limited per IP address).
//! - `POST /api/cv/translate`: see [`translate`] (AI; limited per IP address).
//! - `POST /api/cv/cover-letter`: see [`letter`] (AI; limited per IP address).
//! - `POST /api/cv/entry`: see [`entry`] (AI; limited per IP address).
//! - `POST /api/cv/profile`: see [`profile`] (AI; limited per IP address).
//! - `POST /api/github/repos`: see [`projects`].
//! - `POST /api/cv/projects`: see [`projects`] (AI; limited per IP address).

pub mod cors;
pub mod cv;
pub mod error;
pub mod extract;
pub mod github;
pub mod improve;
pub mod letter;
pub mod pdf;
pub mod entry;
pub mod profile;
pub mod projects;
pub mod rate_limit;
pub mod state;
pub mod tailor;
pub mod translate;
pub mod trends;

#[cfg(test)]
mod test_util;

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::middleware;
use axum::routing::post;

pub use cors::{DEFAULT_ALLOWED_ORIGINS, InvalidOrigin, split_origin_list};
pub use error::{ErrorBody, ErrorDetail};
pub use state::{AppState, DEFAULT_AI_REQUESTS_PER_HOUR};

/// Largest accepted request body. CVs are small; this leaves room for
/// embedded fonts.
pub const MAX_UPLOAD_BYTES: usize = 10 * 1024 * 1024;

/// Builds the API router without AI; browsers may call it from
/// `allowed_origins`.
///
/// # Errors
/// Returns [`InvalidOrigin`] for the first origin that is not of the form
/// `scheme://host[:port]` (no path, no trailing slash, no wildcard).
pub fn router<S: AsRef<str>>(allowed_origins: &[S]) -> Result<Router, InvalidOrigin> {
    router_with(allowed_origins, AppState::without_ai())
}

/// Builds the API router with `state` (the AI provider and its limit).
///
/// # Errors
/// As [`router`].
pub fn router_with<S: AsRef<str>>(
    allowed_origins: &[S],
    state: AppState,
) -> Result<Router, InvalidOrigin> {
    let cors = cors::layer(allowed_origins)?;
    let ai = Router::new()
        .route("/api/cv/extract", post(extract::extract_upload))
        .route("/api/cv/improve", post(improve::improve))
        .route("/api/cv/tailor", post(tailor::tailor_upload))
        .route("/api/cv/trends", post(trends::trends))
        .route("/api/cv/translate", post(translate::translate))
        .route("/api/cv/cover-letter", post(letter::cover_letter))
        .route("/api/cv/profile", post(profile::profile))
        .route("/api/cv/entry", post(entry::entry))
        .route("/api/cv/projects", post(projects::projects))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            rate_limit::limit,
        ));
    Ok(Router::new()
        .route("/api/pdf/parse", post(pdf::parse_upload))
        .route("/api/cv/sections", post(cv::sections_upload))
        .route("/api/github/repos", post(projects::repos))
        .merge(ai)
        .with_state(state)
        .layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES))
        .layer(cors))
}
