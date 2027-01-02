//! API error responses.

use axum::Json;
use axum::extract::multipart::MultipartError;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use cv_core::PdfParseError;
use cv_core::llm::LlmError;
use serde::{Deserialize, Serialize};

use crate::github::GithubError;
use crate::pdf::FILE_FIELD;

/// JSON body of every error response.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ErrorBody {
    /// The error details.
    pub error: ErrorDetail,
}

/// A machine-readable code and a human-readable message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ErrorDetail {
    /// Stable code, e.g. `not_pdf` or `missing_file`.
    pub code: String,
    /// Message that can be shown to the user.
    pub message: String,
}

/// Why a request to the API failed.
#[derive(Debug)]
pub(crate) enum ApiError {
    MissingFile,
    /// The `lang` query parameter names a language we have no feedback in.
    UnsupportedLanguage,
    BadUpload(MultipartError),
    Pdf(PdfParseError),
    /// The JSON body is missing, malformed or not the expected shape.
    BadJson,
    /// The CV has no text to send to the AI.
    NoText,
    /// The job description is too long.
    JobTooLong,
    /// No job description was sent where one is needed.
    MissingJob,
    /// The answers to questions are too long.
    AnswersTooLong,
    /// The CV has more text than the AI request allows.
    CvTooLong,
    /// No AI provider is configured.
    AiUnavailable,
    /// Too many AI requests from this address.
    RateLimited,
    /// The AI request failed.
    Ai(LlmError),
    /// The person's repositories could not be read.
    Github(GithubError),
    Internal,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::MissingFile => (
                StatusCode::BAD_REQUEST,
                "missing_file",
                format!("send the PDF in a multipart form field named `{FILE_FIELD}`"),
            ),
            Self::UnsupportedLanguage => (
                StatusCode::BAD_REQUEST,
                "unsupported_language",
                "`lang` must be `en` or `fi`".to_string(),
            ),
            Self::BadUpload(error) => {
                let status = error.status();
                let code = if status == StatusCode::PAYLOAD_TOO_LARGE {
                    "file_too_large"
                } else {
                    "bad_upload"
                };
                (status, code, error.body_text())
            }
            // A missing or failing PDF reader is our problem, not the
            // file's: answer 500 without internal details.
            Self::Pdf(PdfParseError::ReaderMissing | PdfParseError::ReaderFailed(_)) => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal_error",
                "the server could not process the file".to_string(),
            ),
            Self::Pdf(error) => {
                let status = match error {
                    PdfParseError::NotPdf => StatusCode::UNSUPPORTED_MEDIA_TYPE,
                    PdfParseError::Empty => StatusCode::BAD_REQUEST,
                    _ => StatusCode::UNPROCESSABLE_ENTITY,
                };
                (status, error.code(), error.to_string())
            }
            Self::BadJson => (
                StatusCode::BAD_REQUEST,
                "bad_json",
                "the request body is not the expected JSON".to_string(),
            ),
            Self::JobTooLong => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "job_too_long",
                format!(
                    "the job description has more than {} characters",
                    cv_core::MAX_JOB_CHARS
                ),
            ),
            Self::MissingJob => (
                StatusCode::BAD_REQUEST,
                "missing_job",
                "send the job description as `jobDescription`".to_string(),
            ),
            Self::AnswersTooLong => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "answers_too_long",
                "the answers have too much text".to_string(),
            ),
            Self::NoText => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "no_text",
                "the PDF has no text to read".to_string(),
            ),
            Self::CvTooLong => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "cv_too_long",
                "the PDF has more text than a CV should".to_string(),
            ),
            Self::AiUnavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "ai_unavailable",
                "AI features are not available right now".to_string(),
            ),
            Self::RateLimited => (
                StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                "too many AI requests, try again later".to_string(),
            ),
            Self::Ai(LlmError::NotInstalled) => (
                StatusCode::SERVICE_UNAVAILABLE,
                "ai_not_installed",
                "Claude Code is not installed on this computer".to_string(),
            ),
            Self::Ai(LlmError::NotSignedIn) => (
                StatusCode::SERVICE_UNAVAILABLE,
                "ai_not_signed_in",
                "Claude Code is not signed in: run `claude` in a terminal".to_string(),
            ),
            Self::Ai(LlmError::Busy) => (
                StatusCode::SERVICE_UNAVAILABLE,
                "ai_busy",
                "the AI service is busy, try again in a moment".to_string(),
            ),
            // Details stay on the server: they are not the user's to fix. They
            // never include CV or job text.
            Self::Ai(error) => {
                eprintln!("ai request failed: {error}");
                (
                    StatusCode::BAD_GATEWAY,
                    "ai_failed",
                    "the AI could not read this CV, try again later".to_string(),
                )
            }
            Self::Github(GithubError::BadName | GithubError::NotFound) => (
                StatusCode::NOT_FOUND,
                "github_not_found",
                "GitHub has no such user or public repository".to_string(),
            ),
            Self::Github(GithubError::Limited) => (
                StatusCode::SERVICE_UNAVAILABLE,
                "github_limited",
                "GitHub allows no more requests for now, try again in an hour".to_string(),
            ),
            Self::Github(GithubError::Failed) => (
                StatusCode::BAD_GATEWAY,
                "github_failed",
                "GitHub could not be reached".to_string(),
            ),
            Self::Internal => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal_error",
                "the server could not process the file".to_string(),
            ),
        };
        let body = ErrorBody {
            error: ErrorDetail {
                code: code.to_string(),
                message,
            },
        };
        (status, Json(body)).into_response()
    }
}

#[cfg(test)]
mod tests {
    use axum::body::to_bytes;

    use super::*;

    async fn render(error: ApiError) -> (StatusCode, ErrorBody) {
        let response = error.into_response();
        let status = response.status();
        let bytes = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body reads");
        (status, serde_json::from_slice(&bytes).expect("error JSON"))
    }

    #[tokio::test]
    async fn reader_problems_are_internal_errors_without_details() {
        for error in [
            PdfParseError::ReaderMissing,
            PdfParseError::ReaderFailed("pipe broke at /usr/bin/pdftotext".into()),
        ] {
            let (status, body) = render(ApiError::Pdf(error)).await;

            assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
            assert_eq!(body.error.code, "internal_error");
            assert!(!body.error.message.contains("pdftotext"));
        }
    }

    #[tokio::test]
    async fn slow_or_huge_pdfs_are_unprocessable() {
        for (error, code) in [
            (PdfParseError::Timeout, "pdf_timeout"),
            (PdfParseError::TooMuchText, "too_much_text"),
        ] {
            let (status, body) = render(ApiError::Pdf(error)).await;

            assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
            assert_eq!(body.error.code, code);
        }
    }
}
