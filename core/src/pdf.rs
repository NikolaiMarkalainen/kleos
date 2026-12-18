//! PDF text extraction.
//!
//! [`parse_pdf`] turns the bytes of a PDF file into plain text, page by page.
//! It is the first step of both the CV audit and job tailoring: later steps
//! read the CV's structure from this text.

use std::panic::{AssertUnwindSafe, catch_unwind};

use pdf_extract::{Document, PlainTextOutput, output_doc_page};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::util::text::normalize_extracted_text;

/// How far into the file the `%PDF-` header may start (as the PDF spec allows).
const HEADER_SEARCH_WINDOW: usize = 1024;

/// Text extracted from a PDF file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedPdf {
    /// Number of pages in the document.
    pub page_count: u32,
    /// One entry per page, in document order.
    pub pages: Vec<PdfPage>,
    /// `false` when no page has any text a machine can read, which usually
    /// means the PDF is a scan or an image. ATS software cannot read such a CV.
    pub has_extractable_text: bool,
}

impl ParsedPdf {
    /// All pages' text joined with a blank line between pages.
    pub fn full_text(&self) -> String {
        self.pages
            .iter()
            .map(|page| page.text.as_str())
            .filter(|text| !text.is_empty())
            .collect::<Vec<_>>()
            .join("\n\n")
    }
}

/// The text of one PDF page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPage {
    /// Page number, starting at 1.
    pub number: u32,
    /// The page's text, one line per text line, with whitespace tidied.
    /// Empty when the page has no extractable text.
    pub text: String,
}

/// Why a PDF could not be parsed.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum PdfParseError {
    /// No bytes were given.
    #[error("the file is empty")]
    Empty,
    /// The bytes do not start with a PDF header.
    #[error("the file is not a PDF")]
    NotPdf,
    /// The PDF needs a password to open.
    #[error("the PDF is password-protected")]
    Encrypted,
    /// The PDF opened but has no pages.
    #[error("the PDF has no pages")]
    NoPages,
    /// The PDF is damaged or uses features the reader does not support.
    #[error("the PDF could not be read: {0}")]
    Malformed(String),
    /// One page could not be read.
    #[error("could not read text on page {page}: {reason}")]
    Page {
        /// The page number, starting at 1.
        page: u32,
        /// What went wrong.
        reason: String,
    },
}

impl PdfParseError {
    /// A stable, machine-readable code for this error (for API responses).
    pub fn code(&self) -> &'static str {
        match self {
            Self::Empty => "empty_file",
            Self::NotPdf => "not_pdf",
            Self::Encrypted => "encrypted_pdf",
            Self::NoPages => "no_pages",
            Self::Malformed(_) => "malformed_pdf",
            Self::Page { .. } => "page_unreadable",
        }
    }
}

/// Extracts the text of every page of a PDF given as bytes.
///
/// A PDF without any readable text (for example a scanned CV) is not an
/// error: it parses with [`ParsedPdf::has_extractable_text`] set to `false`,
/// so the audit can report it as a finding.
///
/// # Errors
/// Returns a [`PdfParseError`] when the bytes are empty, not a PDF,
/// password-protected, damaged, or have no pages.
pub fn parse_pdf(bytes: &[u8]) -> Result<ParsedPdf, PdfParseError> {
    if bytes.is_empty() {
        return Err(PdfParseError::Empty);
    }
    if !has_pdf_header(bytes) {
        return Err(PdfParseError::NotPdf);
    }

    let doc = guard(|| load_document(bytes))
        .unwrap_or_else(|reason| Err(PdfParseError::Malformed(reason)))?;

    let page_numbers: Vec<u32> = doc.get_pages().into_keys().collect();
    if page_numbers.is_empty() {
        return Err(PdfParseError::NoPages);
    }

    let mut pages = Vec::with_capacity(page_numbers.len());
    for number in page_numbers {
        let raw = guard(|| extract_page(&doc, number))
            .and_then(|result| result)
            .map_err(|reason| PdfParseError::Page {
                page: number,
                reason,
            })?;
        pages.push(PdfPage {
            number,
            text: normalize_extracted_text(&raw),
        });
    }

    let has_extractable_text = pages.iter().any(|page| !page.text.is_empty());
    Ok(ParsedPdf {
        page_count: u32::try_from(pages.len()).unwrap_or(u32::MAX),
        pages,
        has_extractable_text,
    })
}

/// Whether `%PDF-` appears within the first [`HEADER_SEARCH_WINDOW`] bytes.
fn has_pdf_header(bytes: &[u8]) -> bool {
    let window = &bytes[..bytes.len().min(HEADER_SEARCH_WINDOW)];
    window.windows(5).any(|w| w == b"%PDF-")
}

/// Loads the document; opens PDFs that only have an owner password (an
/// empty user password), and rejects those that need a real password.
fn load_document(bytes: &[u8]) -> Result<Document, PdfParseError> {
    let mut doc = Document::load_mem(bytes).map_err(map_lopdf_error)?;
    if doc.is_encrypted() {
        doc.decrypt("").map_err(|_| PdfParseError::Encrypted)?;
    }
    Ok(doc)
}

fn map_lopdf_error(error: pdf_extract::Error) -> PdfParseError {
    match error {
        pdf_extract::Error::Decryption(_) => PdfParseError::Encrypted,
        other => PdfParseError::Malformed(other.to_string()),
    }
}

fn extract_page(doc: &Document, number: u32) -> Result<String, String> {
    let mut text = String::new();
    let mut output = PlainTextOutput::new(&mut text);
    output_doc_page(doc, &mut output, number).map_err(|e| e.to_string())?;
    Ok(text)
}

/// Runs `f`, turning a panic inside the PDF library into an error: a
/// damaged upload must never take the whole process down.
fn guard<T>(f: impl FnOnce() -> T) -> Result<T, String> {
    catch_unwind(AssertUnwindSafe(f)).map_err(|_| "the PDF reader failed on this file".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::build_pdf;

    #[test]
    fn reads_text_of_every_page_in_order() {
        let bytes = build_pdf(&[
            &[
                "Jane Example",
                "jane.example@example.com",
                "Experience",
                "Senior Engineer, Acme Oy, Jan 2022 - Mar 2024",
            ],
            &["Education", "MSc Computer Science, University of Helsinki"],
        ]);

        let parsed = parse_pdf(&bytes).expect("parses");

        assert_eq!(parsed.page_count, 2);
        assert!(parsed.has_extractable_text);
        assert_eq!(parsed.pages[0].number, 1);
        assert_eq!(
            parsed.pages[0].text,
            "Jane Example\njane.example@example.com\nExperience\n\
             Senior Engineer, Acme Oy, Jan 2022 - Mar 2024"
        );
        assert_eq!(parsed.pages[1].number, 2);
        assert_eq!(
            parsed.pages[1].text,
            "Education\nMSc Computer Science, University of Helsinki"
        );
        assert!(parsed.full_text().starts_with("Jane Example\n"));
        assert!(parsed.full_text().contains("Mar 2024\n\nEducation"));
    }

    #[test]
    fn page_without_text_is_flagged_not_an_error() {
        let bytes = build_pdf(&[&[]]);

        let parsed = parse_pdf(&bytes).expect("parses");

        assert_eq!(parsed.page_count, 1);
        assert_eq!(parsed.pages[0].text, "");
        assert!(!parsed.has_extractable_text);
        assert_eq!(parsed.full_text(), "");
    }

    #[test]
    fn mixed_text_and_blank_pages_count_as_having_text() {
        let bytes = build_pdf(&[&[], &["Skills"]]);

        let parsed = parse_pdf(&bytes).expect("parses");

        assert_eq!(parsed.page_count, 2);
        assert!(parsed.has_extractable_text);
        assert_eq!(parsed.full_text(), "Skills");
    }

    #[test]
    fn rejects_empty_input() {
        assert_eq!(parse_pdf(&[]), Err(PdfParseError::Empty));
    }

    #[test]
    fn rejects_non_pdf_bytes() {
        assert_eq!(
            parse_pdf(b"Jane Example, CV in plain text"),
            Err(PdfParseError::NotPdf)
        );
    }

    #[test]
    fn rejects_truncated_pdf_without_panicking() {
        let bytes = build_pdf(&[&["Jane Example"]]);
        let truncated = &bytes[..bytes.len() / 3];

        let error = parse_pdf(truncated).expect_err("must fail");

        assert!(
            matches!(
                error,
                PdfParseError::Malformed(_) | PdfParseError::NoPages | PdfParseError::Page { .. }
            ),
            "unexpected error: {error:?}"
        );
    }

    #[test]
    fn header_may_follow_leading_bytes() {
        assert!(has_pdf_header(b"\xEF\xBB\xBF%PDF-1.7"));
        assert!(!has_pdf_header(b"%PD"));
    }

    #[test]
    fn serializes_with_camel_case_fields() {
        let parsed = ParsedPdf {
            page_count: 1,
            pages: vec![PdfPage {
                number: 1,
                text: "Hi".into(),
            }],
            has_extractable_text: true,
        };

        let json = serde_json::to_value(&parsed).expect("serializes");

        assert_eq!(
            json,
            serde_json::json!({
                "pageCount": 1,
                "pages": [{ "number": 1, "text": "Hi" }],
                "hasExtractableText": true
            })
        );
    }

    #[test]
    fn error_codes_are_stable() {
        assert_eq!(PdfParseError::NotPdf.code(), "not_pdf");
        assert_eq!(PdfParseError::Encrypted.code(), "encrypted_pdf");
    }
}
