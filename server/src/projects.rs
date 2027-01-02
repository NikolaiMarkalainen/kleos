//! Project entries for a CV from the person's public GitHub repositories.
//!
//! - `POST /api/github/repos` with `{ "user": string }` answers
//!   `{ "repos": [Repo] }`, latest change first. No AI.
//! - `POST /api/cv/projects?lang=` with `{ "repos": ["owner/name"] }` reads
//!   those repositories and has the AI write an entry for each in the CV's
//!   language `lang`. Responds `200` with [`ProjectDescriptions`]. Limited
//!   per IP address like the other AI endpoints.
//!
//! Nothing is stored.

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Query, State};
use cv_core::{MAX_REPOS, ProjectDescriptions, describe_projects};
use serde::{Deserialize, Serialize};

use crate::cv::SectionsQuery;
use crate::error::ApiError;
use crate::github::Repo;
use crate::state::AppState;

/// Body of `POST /api/github/repos`.
#[derive(Debug, Deserialize)]
pub(crate) struct ReposBody {
    user: String,
}

/// Answer of `POST /api/github/repos`.
#[derive(Debug, Serialize)]
pub(crate) struct Repos {
    repos: Vec<Repo>,
}

/// Body of `POST /api/cv/projects`.
#[derive(Debug, Deserialize)]
pub(crate) struct ProjectsBody {
    repos: Vec<String>,
}

pub(crate) async fn repos(
    State(state): State<AppState>,
    body: Result<Json<ReposBody>, JsonRejection>,
) -> Result<Json<Repos>, ApiError> {
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;
    let repos = state
        .github
        .repos(body.user.trim())
        .await
        .map_err(ApiError::Github)?;
    Ok(Json(Repos { repos }))
}

pub(crate) async fn projects(
    State(state): State<AppState>,
    Query(query): Query<SectionsQuery>,
    body: Result<Json<ProjectsBody>, JsonRejection>,
) -> Result<Json<ProjectDescriptions>, ApiError> {
    let language = query.language()?;
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;
    if body.repos.is_empty() || body.repos.len() > MAX_REPOS {
        return Err(ApiError::BadJson);
    }
    let sources = state
        .github
        .sources(&body.repos)
        .await
        .map_err(ApiError::Github)?;
    let written = describe_projects(llm.as_ref(), &sources, language)
        .await
        .map_err(ApiError::from)?;
    let usage = &written.usage;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={} projects={}",
        usage.task,
        usage.model,
        usage.input_tokens,
        usage.output_tokens,
        written.projects.len()
    );
    Ok(Json(written))
}
