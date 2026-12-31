//! `POST /api/cv/tailor`: the CV and a job description in, everything out.
//!
//! A multipart upload with the PDF in `file` and the job ad's text in
//! `jobDescription`, with the optional `lang` query parameter. Runs the steps
//! of `/api/cv/extract` and `/api/cv/improve` in one request and responds
//! `200` with [`Tailoring`]: the CV's contents, how well they match the job,
//! proposed changes with reasons, and questions about the blanks (what the
//! job asks for and the CV doesn't show). Blanks are never filled in by the
//! AI: send the user's answers with `content` to `/api/cv/improve`.
//!
//! Two AI calls, but one request towards the per-IP limit. Nothing is stored.

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Multipart, Query, State};
use cv_core::{
    Extraction, ImproveOptions, Improvement, MAX_JOB_CHARS, extract_content, improve_content,
};
use serde::Serialize;

use crate::cv::SectionsQuery;
use crate::error::ApiError;
use crate::pdf::FILE_FIELD;
use crate::state::AppState;
use crate::{extract, improve};

/// The multipart field with the job ad's text.
const JOB_FIELD: &str = "jobDescription";

/// Answer of `POST /api/cv/tailor`.
#[derive(Debug, Serialize)]
pub struct Tailoring {
    /// As from `POST /api/cv/extract`.
    pub extraction: Extraction,
    /// As from `POST /api/cv/improve` with a job description.
    pub improvement: Improvement,
}

pub(crate) async fn tailor_upload(
    State(state): State<AppState>,
    Query(query): Query<SectionsQuery>,
    multipart: Multipart,
) -> Result<Json<Tailoring>, ApiError> {
    let language = query.language()?;
    let llm = state.llm.clone().ok_or(ApiError::AiUnavailable)?;
    let (pdf, job) = read_form(multipart).await?;
    let sections = extract::read_sections(pdf, language).await?;

    let extraction = extract_content(llm.as_ref(), &sections, language)
        .await
        .map_err(ApiError::from)?;
    extract::log_usage(&extraction);
    let improvement = improve_content(
        llm.as_ref(),
        &extraction.content,
        language,
        ImproveOptions {
            job_description: Some(&job),
            ..ImproveOptions::default()
        },
    )
    .await
    .map_err(ApiError::from)?;
    improve::log_usage(&improvement);
    Ok(Json(Tailoring {
        extraction,
        improvement,
    }))
}

/// The PDF and the job description, in any order. A bad job description is
/// refused here, before any AI call.
async fn read_form(mut multipart: Multipart) -> Result<(Bytes, String), ApiError> {
    let (mut pdf, mut job) = (None, None);
    while let Some(field) = multipart.next_field().await.map_err(ApiError::BadUpload)? {
        match field.name() {
            Some(FILE_FIELD) => pdf = Some(field.bytes().await.map_err(ApiError::BadUpload)?),
            Some(JOB_FIELD) => job = Some(field.text().await.map_err(ApiError::BadUpload)?),
            _ => {}
        }
    }
    let pdf = pdf.ok_or(ApiError::MissingFile)?;
    let job = job
        .filter(|job| !job.trim().is_empty())
        .ok_or(ApiError::MissingJob)?;
    if job.chars().count() > MAX_JOB_CHARS {
        return Err(ApiError::JobTooLong);
    }
    Ok((pdf, job))
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use axum::http::StatusCode;
    use cv_core::llm::{JsonReply, JsonRequest, LlmError, LlmFuture, LlmProvider, TokenUsage};
    use cv_core::test_support::build_pdf;
    use serde_json::{Value, json};

    use super::*;
    use crate::test_util::{BOUNDARY, multipart_body, post_upload_with};

    /// Answers each step with its own made-up reply.
    struct FakeProvider;

    impl LlmProvider for FakeProvider {
        fn complete_json(&self, request: JsonRequest) -> LlmFuture<'_> {
            let json = if request.task == "cv_extract" {
                json!({
                    "name": "Jane Example", "headline": null,
                    "contact": { "email": null, "phone": null, "location": null,
                                 "linkedin": null, "websites": [] },
                    "summary": null,
                    "experience": [{ "title": "Engineer", "employer": "Acme Oy",
                                     "location": null, "start": null, "end": null,
                                     "highlights": ["worked on billing in Rust"] }],
                    "education": [], "skills": [], "languages": [],
                    "certifications": [], "projects": [], "otherSections": []
                })
            } else {
                assert!(request.user.contains("Must know Rust and Docker."));
                json!({
                    "proposals": [{ "path": "experience[0].highlights[0]",
                                    "proposed": "Built billing in Rust.",
                                    "reason": "Starts with a verb.", "basedOn": [] }],
                    "questions": [{ "path": "skills", "question": "Have you used Docker?" }],
                    "keywords": [{ "term": "Docker", "aliases": [], "kind": "hard_skill",
                                   "importance": "required" }]
                })
            };
            Box::pin(async move {
                Ok(JsonReply {
                    json,
                    usage: TokenUsage {
                        task: request.task.to_string(),
                        model: "fake".into(),
                        input_tokens: 1,
                        output_tokens: 1,
                    },
                })
            })
        }
    }

    struct SignedOut;

    impl LlmProvider for SignedOut {
        fn complete_json(&self, _: JsonRequest) -> LlmFuture<'_> {
            Box::pin(async { Err(LlmError::NotSignedIn) })
        }
    }

    async fn post(llm: Arc<dyn LlmProvider>, job: Option<&str>) -> (StatusCode, Value) {
        let pdf = build_pdf(&[&[
            "Jane Example",
            "Experience",
            "Engineer, Acme Oy",
            "worked on billing in Rust",
        ]]);
        let mut body = Vec::new();
        if let Some(job) = job {
            body.extend_from_slice(
                format!(
                    "--{BOUNDARY}\r\nContent-Disposition: form-data; \
                     name=\"{JOB_FIELD}\"\r\n\r\n{job}\r\n"
                )
                .as_bytes(),
            );
        }
        body.extend(multipart_body(FILE_FIELD, "cv.pdf", &pdf));
        post_upload_with(AppState::new(Some(llm), 5), "/api/cv/tailor", body).await
    }

    #[tokio::test]
    async fn returns_contents_match_changes_and_blanks_in_one_answer() {
        let (status, json) = post(Arc::new(FakeProvider), Some("Must know Rust and Docker.")).await;

        assert_eq!(status, StatusCode::OK, "{json}");
        assert_eq!(json["extraction"]["content"]["name"], "Jane Example");
        let improvement = &json["improvement"];
        assert_eq!(
            improvement["proposals"][0]["proposed"],
            "Built billing in Rust."
        );
        assert_eq!(
            improvement["questions"][0]["question"],
            "Have you used Docker?"
        );
        assert_eq!(improvement["jobMatch"]["keywords"][0]["found"], false);
    }

    #[tokio::test]
    async fn refuses_a_missing_or_long_job_and_explains_a_missing_sign_in() {
        let long = "x".repeat(MAX_JOB_CHARS + 1);
        for (job, status, code) in [
            (None, StatusCode::BAD_REQUEST, "missing_job"),
            (Some(" "), StatusCode::BAD_REQUEST, "missing_job"),
            (
                Some(long.as_str()),
                StatusCode::UNPROCESSABLE_ENTITY,
                "job_too_long",
            ),
            (
                Some("Rust"),
                StatusCode::SERVICE_UNAVAILABLE,
                "ai_not_signed_in",
            ),
        ] {
            let (got, json) = post(Arc::new(SignedOut), job).await;
            assert_eq!(got, status);
            assert_eq!(json["error"]["code"], code);
        }
    }
}
