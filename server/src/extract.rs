//! `POST /api/cv/extract`: fills in a CV's contents with AI, verified
//! against the CV.
//!
//! The request is the same multipart upload as `POST /api/pdf/parse`, with
//! the same optional `lang` query parameter as `POST /api/cv/sections`.
//! Responds `200` with [`Extraction`] as JSON: the CV's contents in its own
//! words (anything the AI returned that is not in the CV is removed and
//! listed in `removed`), findings about them, and the tokens used.
//!
//! Costs money per call, so requests are limited per IP address (`429
//! rate_limited`). Without an API key the endpoint answers `503
//! ai_unavailable`. Nothing is stored, and CV text is never logged: only the
//! token usage is.

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Multipart, Query, State};
use cv_core::{
    CvSections, ExtractError, Extraction, Language, extract_content, parse_pdf, split_sections,
};

use crate::cv::SectionsQuery;
use crate::error::ApiError;
use crate::pdf::read_pdf_field;
use crate::state::AppState;

pub(crate) async fn extract_upload(
    State(state): State<AppState>,
    Query(query): Query<SectionsQuery>,
    multipart: Multipart,
) -> Result<Json<Extraction>, ApiError> {
    let language = query.language()?;
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let bytes = read_pdf_field(multipart).await?;
    let sections = read_sections(bytes, language).await?;

    let extraction = extract_content(llm.as_ref(), &sections, language)
        .await
        .map_err(ApiError::from)?;
    log_usage(&extraction);
    Ok(Json(extraction))
}

/// Logs token usage and counts only: never CV text.
pub(crate) fn log_usage(extraction: &Extraction) {
    let usage = &extraction.usage;
    println!(
        "llm usage: task={} model={} input_tokens={} output_tokens={} removed_values={}",
        usage.task,
        usage.model,
        usage.input_tokens,
        usage.output_tokens,
        extraction.removed.len()
    );
}

/// Parses a PDF and splits it into sections, off the async threads.
pub(crate) async fn read_sections(pdf: Bytes, language: Language) -> Result<CvSections, ApiError> {
    tokio::task::spawn_blocking(move || {
        let parsed = parse_pdf(&pdf).map_err(ApiError::Pdf)?;
        split_sections(&parsed, language).map_err(|_| ApiError::Internal)
    })
    .await
    .map_err(|_| ApiError::Internal)?
}

impl From<ExtractError> for ApiError {
    fn from(error: ExtractError) -> Self {
        match error {
            ExtractError::NoText => Self::NoText,
            ExtractError::TooLong => Self::CvTooLong,
            ExtractError::Llm(error) => Self::Ai(error),
            ExtractError::Ruleset(_) => Self::Internal,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use axum::http::StatusCode;
    use cv_core::llm::{JsonReply, JsonRequest, LlmError, LlmFuture, LlmProvider, TokenUsage};
    use cv_core::test_support::build_pdf;
    use serde_json::{Value, json};

    use crate::state::AppState;
    use crate::test_util::{multipart_body, post_upload_with};

    const PATH: &str = "/api/cv/extract";

    struct FakeProvider(Result<Value, LlmError>);

    impl LlmProvider for FakeProvider {
        fn complete_json(&self, request: JsonRequest) -> LlmFuture<'_> {
            let reply = self.0.clone().map(|json| JsonReply {
                json,
                usage: TokenUsage {
                    task: request.task.to_string(),
                    model: "fake".into(),
                    input_tokens: 10,
                    output_tokens: 5,
                },
            });
            Box::pin(async move { reply })
        }
    }

    fn state(reply: Result<Value, LlmError>, per_hour: u32) -> AppState {
        AppState::new(Some(Arc::new(FakeProvider(reply))), per_hour)
    }

    fn reply() -> Value {
        json!({
            "name": "Jane Example", "headline": null,
            "contact": { "email": null, "phone": null, "location": null,
                         "linkedin": null, "websites": [] },
            "summary": null,
            "experience": [{ "title": "Senior Engineer", "employer": "Acme Oy",
                             "location": null, "start": null, "end": null,
                             "highlights": ["Invented highlight"] }],
            "education": [], "skills": ["Rust"], "languages": [],
            "certifications": [], "projects": [], "otherSections": []
        })
    }

    fn cv() -> Vec<u8> {
        build_pdf(&[&[
            "Jane Example",
            "Experience",
            "Senior Engineer, Acme Oy",
            "Skills",
            "Rust",
        ]])
    }

    #[tokio::test]
    async fn returns_verified_contents_and_findings() {
        let (status, json) = post_upload_with(
            state(Ok(reply()), 5),
            &format!("{PATH}?lang=fi"),
            multipart_body("file", "cv.pdf", &cv()),
        )
        .await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["content"]["name"], "Jane Example");
        assert_eq!(json["content"]["skills"], json!(["Rust"]));
        assert_eq!(json["content"]["experience"][0]["highlights"], json!([]));
        assert_eq!(json["removed"][0]["value"], "Invented highlight");
        assert_eq!(
            json["findings"][0]["ruleId"],
            "content.experience_missing_dates"
        );
        assert_eq!(json["findings"][0]["title"], "Lisää työpaikalle ajanjakso");
        assert_eq!(json["usage"]["outputTokens"], 5);
        assert_eq!(json["language"], "fi");
    }

    #[tokio::test]
    async fn without_an_api_key_the_endpoint_is_unavailable() {
        let (status, json) = post_upload_with(
            AppState::without_ai(),
            PATH,
            multipart_body("file", "cv.pdf", &cv()),
        )
        .await;

        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(json["error"]["code"], "ai_unavailable");
    }

    #[tokio::test]
    async fn ai_errors_have_their_own_codes() {
        for (error, status, code) in [
            (LlmError::Busy, StatusCode::SERVICE_UNAVAILABLE, "ai_busy"),
            (LlmError::Refused, StatusCode::BAD_GATEWAY, "ai_failed"),
            (
                LlmError::Failed("detail".into()),
                StatusCode::BAD_GATEWAY,
                "ai_failed",
            ),
        ] {
            let (got, json) = post_upload_with(
                state(Err(error), 5),
                PATH,
                multipart_body("file", "cv.pdf", &cv()),
            )
            .await;

            assert_eq!(got, status);
            assert_eq!(json["error"]["code"], code);
            assert!(
                !json["error"]["message"]
                    .as_str()
                    .unwrap_or("")
                    .contains("detail")
            );
        }
    }

    #[tokio::test]
    async fn limits_requests_per_address() {
        let state = state(Ok(reply()), 1);

        let (first, _) =
            post_upload_with(state.clone(), PATH, multipart_body("file", "cv.pdf", &cv())).await;
        let (second, json) =
            post_upload_with(state, PATH, multipart_body("file", "cv.pdf", &cv())).await;

        assert_eq!(first, StatusCode::OK);
        assert_eq!(second, StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(json["error"]["code"], "rate_limited");
    }
}
