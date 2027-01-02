//! `POST /api/cv/profile?lang=`: a profile for the top of the CV.
//!
//! The request body is JSON: `{ "content": CvContent, "jobDescription"?:
//! string, "answers"?: [{ path, question, answer }], "instructions"?: string,
//! "bringOut"?: [string], "draft"?: string }`. `lang` is the CV's language.
//! Responds `200` with [`Profile`]. Nothing is stored. Limited per IP address
//! like the other AI endpoints.

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Query, State};
use cv_core::{Answer, CvContent, Profile, ProfileRequest, write_profile};
use serde::Deserialize;

use crate::cv::SectionsQuery;
use crate::error::ApiError;
use crate::state::AppState;

/// Body of `POST /api/cv/profile`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProfileBody {
    content: CvContent,
    #[serde(default)]
    job_description: Option<String>,
    #[serde(default)]
    answers: Vec<Answer>,
    /// What the user wants, in their own words.
    #[serde(default)]
    instructions: Option<String>,
    /// Names of jobs and projects to bring out.
    #[serde(default)]
    bring_out: Vec<String>,
    /// An earlier suggestion to change.
    #[serde(default)]
    draft: Option<String>,
}

pub(crate) async fn profile(
    State(state): State<AppState>,
    Query(query): Query<SectionsQuery>,
    body: Result<Json<ProfileBody>, JsonRejection>,
) -> Result<Json<Profile>, ApiError> {
    let language = query.language()?;
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;
    let request = ProfileRequest {
        content: &body.content,
        language,
        job_description: body.job_description.as_deref(),
        answers: &body.answers,
        instructions: body.instructions.as_deref(),
        bring_out: &body.bring_out,
        draft: body.draft.as_deref(),
    };
    let profile = write_profile(llm.as_ref(), request)
        .await
        .map_err(ApiError::from)?;
    let usage = &profile.usage;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={}",
        usage.task, usage.model, usage.input_tokens, usage.output_tokens
    );
    Ok(Json(profile))
}
