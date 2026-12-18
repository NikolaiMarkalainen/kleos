//! Runs the CV Adjuster HTTP API.
//!
//! Environment:
//! - `CV_SERVER_ADDR`: address to listen on (default `127.0.0.1:8787`).
//! - `CV_SERVER_ALLOWED_ORIGINS`: comma-separated browser origins allowed to
//!   call the API (CORS). Default: the Vite dev and preview servers.
//! - `ANTHROPIC_API_KEY`: key for the Claude API. Without it the server runs
//!   with AI features off (`POST /api/cv/extract` answers `503`). A secret:
//!   keep it in `server/.env` (gitignored; see `server/.env.example`) or the
//!   deployment's secret store, never in code.
//! - `CV_LLM_MODEL`: Claude model to use (default `claude-opus-5-5`).
//! - `CV_AI_REQUESTS_PER_HOUR`: AI requests allowed per IP address per hour
//!   (default 20).
//!
//! In development, variables are also read from `server/.env` and from a
//! `.env` in the working directory or above; real environment variables win.

use std::net::SocketAddr;
use std::process::ExitCode;
use std::sync::Arc;

use cv_core::llm::LlmProvider;
use cv_core::llm::claude::{ClaudeProvider, DEFAULT_MODEL};
use cv_server::{
    AppState, DEFAULT_AI_REQUESTS_PER_HOUR, DEFAULT_ALLOWED_ORIGINS, router_with, split_origin_list,
};

const DEFAULT_ADDR: &str = "127.0.0.1:8787";

/// The AI provider from the environment, or `None` (with a note why) when
/// no key is set. Never prints the key.
fn llm_from_env() -> Result<Option<Arc<dyn LlmProvider>>, String> {
    let key = match std::env::var("ANTHROPIC_API_KEY") {
        Ok(key) if !key.trim().is_empty() => key,
        _ => {
            println!("ANTHROPIC_API_KEY is not set: AI features are off");
            return Ok(None);
        }
    };
    let model = std::env::var("CV_LLM_MODEL").unwrap_or_else(|_| DEFAULT_MODEL.to_string());
    let provider = ClaudeProvider::new(&key, model.clone())
        .map_err(|error| format!("ANTHROPIC_API_KEY: {error}"))?;
    println!("AI features on, model {model}");
    Ok(Some(Arc::new(provider)))
}

#[tokio::main]
async fn main() -> ExitCode {
    // Development convenience; missing files are fine.
    let _ = dotenvy::from_path(concat!(env!("CARGO_MANIFEST_DIR"), "/.env"));
    let _ = dotenvy::dotenv();

    let addr = std::env::var("CV_SERVER_ADDR").unwrap_or_else(|_| DEFAULT_ADDR.to_string());
    let origins_env = std::env::var("CV_SERVER_ALLOWED_ORIGINS").ok();
    let origins = match origins_env.as_deref() {
        Some(list) => split_origin_list(list),
        None => DEFAULT_ALLOWED_ORIGINS.to_vec(),
    };

    let llm = match llm_from_env() {
        Ok(llm) => llm,
        Err(error) => {
            eprintln!("{error}");
            return ExitCode::FAILURE;
        }
    };
    let per_hour = match std::env::var("CV_AI_REQUESTS_PER_HOUR") {
        Ok(value) => match value.trim().parse::<u32>() {
            Ok(n) => n,
            Err(_) => {
                eprintln!("CV_AI_REQUESTS_PER_HOUR must be a whole number, got `{value}`");
                return ExitCode::FAILURE;
            }
        },
        Err(_) => DEFAULT_AI_REQUESTS_PER_HOUR,
    };

    let app = match router_with(&origins, AppState::new(llm, per_hour)) {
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
    // Client addresses are needed for the per-IP AI limit.
    let service = app.into_make_service_with_connect_info::<SocketAddr>();
    if let Err(error) = axum::serve(listener, service).await {
        eprintln!("server stopped: {error}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
