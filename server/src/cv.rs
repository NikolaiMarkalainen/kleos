//! `POST /api/cv/sections`: splits an uploaded CV into its sections.
//!
//! The request is the same multipart upload as `POST /api/pdf/parse` (the
//! PDF in the [`FILE_FIELD`](crate::pdf::FILE_FIELD) field). Responds `200`
//! with [`CvSections`] as JSON: the header lines, the sections in reading
//! order (each line with its page and position), and suggestions such as
//! sections to add. Errors are the same as for `/api/pdf/parse`.
//!
//! Nothing is stored: the upload is parsed and dropped.

use axum::Json;
use axum::extract::Multipart;
use cv_core::{CvSections, parse_pdf, split_sections};

use crate::error::ApiError;
use crate::pdf::read_pdf_field;

pub(crate) async fn sections_upload(multipart: Multipart) -> Result<Json<CvSections>, ApiError> {
    let bytes = read_pdf_field(multipart).await?;
    // Parsing and splitting are CPU-bound; keep them off the async threads.
    let sections = tokio::task::spawn_blocking(move || {
        let parsed = parse_pdf(&bytes).map_err(ApiError::Pdf)?;
        // Only fails if the built-in heading ruleset is broken: a bug.
        split_sections(&parsed).map_err(|_| ApiError::Internal)
    })
    .await
    .map_err(|_| ApiError::Internal)??;
    Ok(Json(sections))
}

#[cfg(test)]
mod tests {
    use axum::http::StatusCode;
    use cv_core::test_support::build_pdf;
    use cv_core::{SectionKind, SectionSuggestion};

    use super::*;
    use crate::test_util::{multipart_body, post_upload_to};

    const PATH: &str = "/api/cv/sections";

    #[tokio::test]
    async fn returns_sections_of_uploaded_cv() {
        let pdf = build_pdf(&[&[
            "Jane Example",
            "Experience",
            "Senior Engineer | Acme Oy | 2022 - 2024",
            "Skills",
            "Rust",
        ]]);

        let (status, json) = post_upload_to(PATH, multipart_body("file", "cv.pdf", &pdf)).await;

        assert_eq!(status, StatusCode::OK);
        let cv: CvSections = serde_json::from_value(json).expect("CvSections JSON");
        assert_eq!(cv.header[0].lines[0].text, "Jane Example");
        let kinds: Vec<SectionKind> = cv.sections.iter().map(|s| s.kind).collect();
        assert_eq!(kinds, [SectionKind::Experience, SectionKind::Skills]);
        assert!(cv.suggestions.contains(&SectionSuggestion::AddSection {
            kind: SectionKind::Education
        }));
    }

    #[tokio::test]
    async fn uses_the_same_upload_errors_as_pdf_parsing() {
        let (status, json) = post_upload_to(PATH, multipart_body("file", "cv.txt", b"text")).await;
        assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
        assert_eq!(json["error"]["code"], "not_pdf");

        let (status, json) = post_upload_to(PATH, multipart_body("other", "cv.pdf", b"x")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(json["error"]["code"], "missing_file");
    }

    #[tokio::test]
    async fn serializes_sections_for_the_frontend() {
        let pdf = build_pdf(&[&["Jane Example", "Skills", "Rust"]]);

        let (_, json) = post_upload_to(PATH, multipart_body("file", "cv.pdf", &pdf)).await;

        let section = &json["sections"][0];
        assert_eq!(section["kind"], "skills");
        assert_eq!(section["standardHeading"], true);
        assert_eq!(section["heading"]["text"], "Skills");
        assert_eq!(section["blocks"][0]["lines"][0]["page"], 1);
        assert!(json["rulesetVersion"].is_u64());
        assert_eq!(json["suggestions"][0]["type"], "add_section");
    }
}
