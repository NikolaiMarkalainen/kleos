//! API error responses.

use axum::Json;
use axum::extract::multipart::MultipartError;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use cv_core::PdfParseError;
use serde::{Deserialize, Serialize};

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
    BadUpload(MultipartError),
    Pdf(PdfParseError),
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
            Self::BadUpload(error) => {
                let status = error.status();
                let code = if status == StatusCode::PAYLOAD_TOO_LARGE {
                    "file_too_large"
                } else {
                    "bad_upload"
                };
                (status, code, error.body_text())
            }
            Self::Pdf(error) => {
                let status = match error {
                    PdfParseError::NotPdf => StatusCode::UNSUPPORTED_MEDIA_TYPE,
                    PdfParseError::Empty => StatusCode::BAD_REQUEST,
                    _ => StatusCode::UNPROCESSABLE_ENTITY,
                };
                (status, error.code(), error.to_string())
            }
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
