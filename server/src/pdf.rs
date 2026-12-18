//! `POST /api/pdf/parse`: extracts the text of an uploaded PDF.
//!
//! The request is a multipart form upload with the PDF in a field named
//! [`FILE_FIELD`]. Responds `200` with a [`ParsedPdf`] as JSON, or an
//! [`ErrorBody`](crate::ErrorBody) with a `4xx` status.

use axum::Json;
use axum::body::Bytes;
use axum::extract::Multipart;
use cv_core::{ParsedPdf, parse_pdf};

use crate::error::ApiError;

/// The multipart field that carries the PDF.
pub const FILE_FIELD: &str = "file";

pub(crate) async fn parse_upload(multipart: Multipart) -> Result<Json<ParsedPdf>, ApiError> {
    let bytes = read_pdf_field(multipart).await?;
    // Parsing is CPU-bound; keep it off the async worker threads.
    let parsed = tokio::task::spawn_blocking(move || parse_pdf(&bytes))
        .await
        .map_err(|_| ApiError::Internal)?
        .map_err(ApiError::Pdf)?;
    Ok(Json(parsed))
}

/// Reads the uploaded file from the [`FILE_FIELD`] form field, skipping any
/// other fields. Size limits apply through the router's body limit.
pub(crate) async fn read_pdf_field(mut multipart: Multipart) -> Result<Bytes, ApiError> {
    loop {
        let field = multipart
            .next_field()
            .await
            .map_err(ApiError::BadUpload)?
            .ok_or(ApiError::MissingFile)?;
        if field.name() == Some(FILE_FIELD) {
            return field.bytes().await.map_err(ApiError::BadUpload);
        }
    }
}

#[cfg(test)]
mod tests {
    use axum::http::StatusCode;
    use cv_core::test_support::build_pdf;

    use super::*;
    use crate::MAX_UPLOAD_BYTES;
    use crate::test_util::{multipart_body, post_upload};

    #[tokio::test]
    async fn parses_uploaded_pdf() {
        let pdf = build_pdf(&[&["Jane Example", "Experience"], &["Skills", "Rust"]]);

        let (status, json) = post_upload(multipart_body("file", "cv.pdf", &pdf)).await;

        assert_eq!(status, StatusCode::OK);
        let parsed: ParsedPdf = serde_json::from_value(json).expect("ParsedPdf JSON");
        assert_eq!(parsed.page_count, 2);
        assert!(parsed.has_extractable_text);
        assert_eq!(parsed.pages[0].text, "Jane Example\nExperience");
        assert_eq!(parsed.pages[1].text, "Skills\nRust");
    }

    #[tokio::test]
    async fn rejects_non_pdf_upload() {
        let (status, json) = post_upload(multipart_body("file", "cv.txt", b"just text")).await;

        assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
        assert_eq!(json["error"]["code"], "not_pdf");
    }

    #[tokio::test]
    async fn rejects_empty_upload() {
        let (status, json) = post_upload(multipart_body("file", "cv.pdf", b"")).await;

        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(json["error"]["code"], "empty_file");
    }

    #[tokio::test]
    async fn requires_file_field() {
        let pdf = build_pdf(&[&["Jane Example"]]);

        let (status, json) = post_upload(multipart_body("document", "cv.pdf", &pdf)).await;

        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(json["error"]["code"], "missing_file");
    }

    #[tokio::test]
    async fn rejects_oversized_upload() {
        let mut big = b"%PDF-1.5\n".to_vec();
        big.resize(MAX_UPLOAD_BYTES + 1, b' ');

        let (status, json) = post_upload(multipart_body("file", "cv.pdf", &big)).await;

        assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
        assert_eq!(json["error"]["code"], "file_too_large");
    }
}
