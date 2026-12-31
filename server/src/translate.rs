//! `POST /api/cv/translate`: a CV's texts in the other language.
//!
//! The request body is JSON: `{ "items": [{ path, text }], "to": "en" | "fi" }`.
//! Responds `200` with [`Translation`]: every item in the same order, checked
//! against its original (see [`translate_texts`]). Limited per IP address like
//! the other AI endpoints.

use axum::Json;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use cv_core::{Language, TextItem, Translation, translate_texts};
use serde::Deserialize;

use crate::error::ApiError;
use crate::state::AppState;

/// Body of `POST /api/cv/translate`.
#[derive(Debug, Deserialize)]
pub(crate) struct TranslateBody {
    items: Vec<TextItem>,
    to: Language,
}

pub(crate) async fn translate(
    State(state): State<AppState>,
    body: Result<Json<TranslateBody>, JsonRejection>,
) -> Result<Json<Translation>, ApiError> {
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let Json(body) = body.map_err(|_| ApiError::BadJson)?;
    let translation = translate_texts(llm.as_ref(), body.items, body.to)
        .await
        .map_err(ApiError::from)?;
    let usage = &translation.usage;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={} items={} kept={}",
        usage.task,
        usage.model,
        usage.input_tokens,
        usage.output_tokens,
        translation.items.len(),
        translation.items.iter().filter(|item| item.kept).count()
    );
    Ok(Json(translation))
}
