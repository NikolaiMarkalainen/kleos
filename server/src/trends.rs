//! `POST /api/cv/trends`: skills in demand now that could suit a CV.
//!
//! The request body is JSON: `{ "content": CvContent, "jobKeywords"?:
//! [string] }`. The AI searches the web, so only skills, job titles and the
//! keywords are passed on (see [`suggest_skills`]). The optional `lang` query
//! parameter (`en` or `fi`) sets the language of the reasons. Responds `200`
//! with [`Trends`]: ideas, each with the web page it comes from. Limited per
//! IP address like the other AI endpoints.

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Query, State};
use cv_core::{CvContent, Trends, TrendsError, suggest_skills};
use serde::Deserialize;

use crate::cv::SectionsQuery;
use crate::error::ApiError;
use crate::state::AppState;

/// Body of `POST /api/cv/trends`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TrendsBody {
    content: CvContent,
    /// Terms of a job ad to lean towards.
    #[serde(default)]
    job_keywords: Vec<String>,
}

pub(crate) async fn trends(
    State(state): State<AppState>,
    Query(query): Query<SectionsQuery>,
    body: Result<Json<TrendsBody>, JsonRejection>,
) -> Result<Json<Trends>, ApiError> {
    let language = query.language()?;
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;
    let trends = suggest_skills(llm.as_ref(), &body.content, &body.job_keywords, language)
        .await
        .map_err(|error| match error {
            TrendsError::NoText => ApiError::NoText,
            TrendsError::Llm(error) => ApiError::Ai(error),
        })?;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={} ideas={}",
        trends.usage.task,
        trends.usage.model,
        trends.usage.input_tokens,
        trends.usage.output_tokens,
        trends.ideas.len()
    );
    Ok(Json(trends))
}
