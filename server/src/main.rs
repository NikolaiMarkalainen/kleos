//! Runs the CV Adjuster HTTP API.
//!
//! Environment:
//! - `CV_SERVER_ADDR`: address to listen on (default `127.0.0.1:8787`).
//! - `CV_SERVER_ALLOWED_ORIGINS`: comma-separated browser origins allowed to
//!   call the API (CORS). Default: the Vite dev and preview servers.

use std::process::ExitCode;

use cv_server::{DEFAULT_ALLOWED_ORIGINS, router, split_origin_list};

const DEFAULT_ADDR: &str = "127.0.0.1:8787";

#[tokio::main]
async fn main() -> ExitCode {
    let addr = std::env::var("CV_SERVER_ADDR").unwrap_or_else(|_| DEFAULT_ADDR.to_string());
    let origins_env = std::env::var("CV_SERVER_ALLOWED_ORIGINS").ok();
    let origins = match origins_env.as_deref() {
        Some(list) => split_origin_list(list),
        None => DEFAULT_ALLOWED_ORIGINS.to_vec(),
    };

    let app = match router(&origins) {
        Ok(app) => app,
        Err(error) => {
            eprintln!("CV_SERVER_ALLOWED_ORIGINS: {error}");
            return ExitCode::FAILURE;
        }
    };
    let listener = match tokio::net::TcpListener::bind(&addr).await {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("could not listen on {addr}: {error}");
            return ExitCode::FAILURE;
        }
    };

    println!("CV Adjuster API listening on http://{addr}");
    println!("Allowed browser origins: {}", origins.join(", "));
    if let Err(error) = axum::serve(listener, app).await {
        eprintln!("server stopped: {error}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
