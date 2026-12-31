//! Runs the CV Adjuster HTTP API.
//!
//! Environment:
//! - `CV_SERVER_ADDR`: address to listen on (default `127.0.0.1:8787`).
//! - `CV_SERVER_ALLOWED_ORIGINS`: comma-separated browser origins allowed to
//!   call the API (CORS). Default: the Vite dev and preview servers.
//! - `CV_LLM_PROVIDER`: `claude-code` (default) runs the signed-in Claude Code
//!   on this computer, for personal use on a loopback address only; `api` uses
//!   the Claude API.
//! - `CV_CLAUDE_BIN`: path of the Claude Code program (default:
//!   `~/.local/bin/claude`, else `claude` on `PATH`).
//! - `ANTHROPIC_API_KEY`: key for the Claude API, only for `api`. Without it
//!   the server then runs with AI features off (`POST /api/cv/extract` answers `503`). A secret:
//!   keep it in `server/.env` (gitignored; see `server/.env.example`) or the
//!   deployment's secret store, never in code.
//! - `CV_LLM_MODEL`: Claude model to use (default `sonnet` for `claude-code`,
//!   `claude-opus-5-5` for `api`).
//! - `CV_AI_REQUESTS_PER_HOUR`: AI requests allowed per IP address per hour
//!   (default 20).
//!
//! In development, variables are also read from `server/.env` and from a
//! `.env` in the working directory or above; real environment variables win.

use std::net::SocketAddr;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use cv_core::llm::LlmProvider;
use cv_core::llm::claude::{self, ClaudeProvider};
use cv_core::llm::claude_code::{self, ClaudeCodeProvider};
use cv_server::{
    AppState, DEFAULT_AI_REQUESTS_PER_HOUR, DEFAULT_ALLOWED_ORIGINS, router_with, split_origin_list,
};

const DEFAULT_ADDR: &str = "127.0.0.1:8787";

/// Which AI the server uses, from `CV_LLM_PROVIDER`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ProviderKind {
    ClaudeCode,
    Api,
}

fn provider_kind(value: Option<&str>) -> Result<ProviderKind, String> {
    match value.map(str::trim) {
        None | Some("" | "claude-code") => Ok(ProviderKind::ClaudeCode),
        Some("api") => Ok(ProviderKind::Api),
        Some(other) => Err(format!(
            "CV_LLM_PROVIDER must be `claude-code` or `api`, got `{other}`"
        )),
    }
}

/// The Claude Code program: `CV_CLAUDE_BIN`, else the installer's default
/// place, else `claude` on `PATH`.
fn claude_program() -> PathBuf {
    if let Some(path) = std::env::var_os("CV_CLAUDE_BIN").filter(|path| !path.is_empty()) {
        return path.into();
    }
    std::env::var_os("HOME")
        .map(|home| PathBuf::from(home).join(".local/bin/claude"))
        .filter(|path| path.exists())
        .unwrap_or_else(|| "claude".into())
}

/// The AI provider from the environment, or `None` (with a note why) when
/// the API is chosen without a key. Never prints the key.
fn llm_from_env(kind: ProviderKind) -> Result<Option<Arc<dyn LlmProvider>>, String> {
    let model = std::env::var("CV_LLM_MODEL")
        .ok()
        .filter(|model| !model.trim().is_empty());
    if kind == ProviderKind::ClaudeCode {
        let model = model.unwrap_or_else(|| claude_code::DEFAULT_MODEL.to_string());
        let provider = ClaudeCodeProvider::new(claude_program(), model.clone())
            .map_err(|error| error.to_string())?;
        println!("AI features on through local Claude Code, model {model}");
        return Ok(Some(Arc::new(provider)));
    }
    let key = match std::env::var("ANTHROPIC_API_KEY") {
        Ok(key) if !key.trim().is_empty() => key,
        _ => {
            println!("ANTHROPIC_API_KEY is not set: AI features are off");
            return Ok(None);
        }
    };
    let model = model.unwrap_or_else(|| claude::DEFAULT_MODEL.to_string());
    let provider = ClaudeProvider::new(&key, model.clone())
        .map_err(|error| format!("ANTHROPIC_API_KEY: {error}"))?;
    println!("AI features on through the Claude API, model {model}");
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

    let provider = match provider_kind(std::env::var("CV_LLM_PROVIDER").ok().as_deref())
        .and_then(|kind| Ok((kind, llm_from_env(kind)?)))
    {
        Ok(provider) => provider,
        Err(error) => {
            eprintln!("{error}");
            return ExitCode::FAILURE;
        }
    };
    let (kind, llm) = provider;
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

    // The user's own subscription must not serve other people.
    let is_local = listener
        .local_addr()
        .is_ok_and(|local| local.ip().is_loopback());
    if kind == ProviderKind::ClaudeCode && !is_local {
        eprintln!(
            "CV_SERVER_ADDR {addr} can be reached from other computers. Local Claude Code is \
             for personal use only: listen on 127.0.0.1, or set CV_LLM_PROVIDER=api."
        );
        return ExitCode::FAILURE;
    }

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_claude_code_is_the_default_provider() {
        assert_eq!(provider_kind(None), Ok(ProviderKind::ClaudeCode));
        assert_eq!(provider_kind(Some("api")), Ok(ProviderKind::Api));
        assert!(provider_kind(Some("other")).is_err());
    }
}
