//! `POST /api/cv/cover-letter`: a cover letter in Finnish and English.
//!
//! The request body is JSON: `{ "content": CvContent, "jobDescription":
//! string, "answers"?: [{ path, question, answer }], "motivation"?: string }`.
//! Responds `200` with [`CoverLetters`]. Nothing is stored. Limited per IP
//! address like the other AI endpoints.

use axum::Json;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use cv_core::{Answer, CoverLetters, CvContent, LetterRequest, write_letters};
use serde::Deserialize;

use crate::error::ApiError;
use crate::state::AppState;

/// Body of `POST /api/cv/cover-letter`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LetterBody {
    content: CvContent,
    job_description: String,
    #[serde(default)]
    answers: Vec<Answer>,
    /// Why the user wants the job, in their own words.
    #[serde(default)]
    motivation: Option<String>,
}

pub(crate) async fn cover_letter(
    State(state): State<AppState>,
    body: Result<Json<LetterBody>, JsonRejection>,
) -> Result<Json<CoverLetters>, ApiError> {
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;
    if body.job_description.trim().is_empty() {
        return Err(ApiError::MissingJob);
    }
    let request = LetterRequest {
        content: &body.content,
        job_description: &body.job_description,
        answers: &body.answers,
        motivation: body.motivation.as_deref(),
    };
    let letters = write_letters(llm.as_ref(), request)
        .await
        .map_err(ApiError::from)?;
    let usage = &letters.usage;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={}",
        usage.task, usage.model, usage.input_tokens, usage.output_tokens
    );
    Ok(Json(letters))
}
