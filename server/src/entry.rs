//! `POST /api/cv/entry?lang=`: a new description for one job or project.
//!
//! The request body is JSON: `{ "entry": EntryText, "jobDescription"?: string,
//! "instructions"?: string }`. `lang` is the CV's language. Responds `200`
//! with [`EntryRewrite`]. Nothing is stored. Limited per IP address like the
//! other AI endpoints.

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Query, State};
use cv_core::{EntryRequest, EntryRewrite, EntryText, rewrite_entry};
use serde::Deserialize;

use crate::cv::SectionsQuery;
use crate::error::ApiError;
use crate::state::AppState;

/// Body of `POST /api/cv/entry`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EntryBody {
    entry: EntryText,
    #[serde(default)]
    job_description: Option<String>,
    /// What the user wants, in their own words.
    #[serde(default)]
    instructions: Option<String>,
}

pub(crate) async fn entry(
    State(state): State<AppState>,
    Query(query): Query<SectionsQuery>,
    body: Result<Json<EntryBody>, JsonRejection>,
) -> Result<Json<EntryRewrite>, ApiError> {
    let language = query.language()?;
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;
    let request = EntryRequest {
        entry: &body.entry,
        language,
        job_description: body.job_description.as_deref(),
        instructions: body.instructions.as_deref(),
    };
    let rewrite = rewrite_entry(llm.as_ref(), request)
        .await
        .map_err(ApiError::from)?;
    let usage = &rewrite.usage;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={}",
        usage.task, usage.model, usage.input_tokens, usage.output_tokens
    );
    Ok(Json(rewrite))
}
