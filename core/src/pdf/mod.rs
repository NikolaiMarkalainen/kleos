//! PDF text extraction.
//!
//! [`parse_pdf`] turns the bytes of a PDF file into text, page by page. It is
//! the first step of both the CV audit and job tailoring.
//!
//! Each page is read twice:
//! - **Reading order and layout** come from Poppler's `pdftotext` (see
//!   [`poppler`]): blocks of lines with their positions, columns read one
//!   after the other. Later steps find the CV's sections in these blocks.
//! - **Stream order** comes from the `pdf-extract` crate: text in the order
//!   the PDF stores it, roughly what simple ATS software reads. Comparing the
//!   two shows whether a layout scrambles the CV for an ATS.
//!
//! `pdftotext` must be installed (the `poppler-utils` package).

mod poppler;

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::PathBuf;
use std::time::Duration;

use pdf_extract::{Document, PlainTextOutput, output_doc_page};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::util::text::normalize_extracted_text;

/// How far into the file the `%PDF-` header may start (as the PDF spec allows).
const HEADER_SEARCH_WINDOW: usize = 1024;

/// How `parse_pdf_with` runs Poppler's `pdftotext`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PdfOptions {
    /// The `pdftotext` program: a name looked up on `PATH`, or a full path.
    pub pdftotext: PathBuf,
    /// Longest time one PDF may take before it is rejected.
    pub timeout: Duration,
    /// Most layout output accepted for one PDF, in bytes (a CV produces a
    /// few hundred kilobytes at most).
    pub max_output_bytes: usize,
}

impl Default for PdfOptions {
    fn default() -> Self {
        Self {
            pdftotext: PathBuf::from("pdftotext"),
            timeout: Duration::from_secs(10),
            max_output_bytes: 32 * 1024 * 1024,
        }
    }
}

/// Text extracted from a PDF file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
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
///
/// Positions are in PDF points (1/72 inch) from the page's top-left corner;
/// y grows downward.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPage {
    /// Page number, starting at 1.
    pub number: u32,
    /// Page width in points.
    pub width: f64,
    /// Page height in points.
    pub height: f64,
    /// Blocks of text (a heading, a paragraph, a list) in reading order.
    pub blocks: Vec<TextBlock>,
    /// The page's text in reading order: one line per text line, a blank
    /// line between blocks. Empty when the page has no extractable text.
    pub text: String,
    /// The page's text in the order the PDF stores it, roughly as simple
    /// ATS software reads it. `None` if that simpler reader failed on this
    /// page, which suggests an ATS may fail too.
    pub stream_text: Option<String>,
}

/// Lines that belong together, such as a heading or a paragraph.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextBlock {
    /// Which text flow the block belongs to, counted from 0 per page. A flow
    /// is text that reads continuously, such as one column; a two-column
    /// layout usually has at least two.
    pub flow: u32,
    /// Area covered by the block.
    pub bbox: BoundingBox,
    /// The block's lines, top to bottom.
    pub lines: Vec<TextLine>,
}

/// One line of text.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextLine {
    /// The line's words separated by single spaces.
    pub text: String,
    /// Area covered by the line.
    pub bbox: BoundingBox,
}

/// A rectangle on the page, in points from the top-left corner.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoundingBox {
    /// Left edge.
    pub x0: f64,
    /// Top edge.
    pub y0: f64,
    /// Right edge.
    pub x1: f64,
    /// Bottom edge.
    pub y1: f64,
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
    /// Reading the PDF took longer than the time limit.
    #[error("reading the PDF took too long")]
    Timeout,
    /// The PDF produced more text output than the limit allows.
    #[error("the PDF contains too much text")]
    TooMuchText,
    /// `pdftotext` (Poppler) is not installed: a server setup problem.
    #[error("the PDF reader (pdftotext from Poppler) is not installed")]
    ReaderMissing,
    /// `pdftotext` could not be run or its output could not be read.
    #[error("the PDF reader failed: {0}")]
    ReaderFailed(String),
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
            Self::Timeout => "pdf_timeout",
            Self::TooMuchText => "too_much_text",
            Self::ReaderMissing => "pdf_reader_missing",
            Self::ReaderFailed(_) => "pdf_reader_failed",
        }
    }
}

/// Extracts the text of every page of a PDF given as bytes, with the
/// default [`PdfOptions`].
///
/// A PDF without any readable text (for example a scanned CV) is not an
/// error: it parses with [`ParsedPdf::has_extractable_text`] set to `false`,
/// so the audit can report it as a finding.
///
/// # Errors
/// Returns a [`PdfParseError`] when the bytes are empty, not a PDF,
/// password-protected, damaged, have no pages, take too long to read, or
/// when `pdftotext` is not installed.
pub fn parse_pdf(bytes: &[u8]) -> Result<ParsedPdf, PdfParseError> {
    parse_pdf_with(bytes, &PdfOptions::default())
}

/// Like [`parse_pdf`], with explicit [`PdfOptions`].
///
/// # Errors
/// As [`parse_pdf`].
pub fn parse_pdf_with(bytes: &[u8], options: &PdfOptions) -> Result<ParsedPdf, PdfParseError> {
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

    let xml = poppler::run_pdftotext(bytes, options)?;
    let layout = poppler::parse_bbox_layout(&xml).map_err(|reason| {
        PdfParseError::ReaderFailed(format!("unexpected pdftotext output: {reason}"))
    })?;

    let mut pages = Vec::with_capacity(layout.len());
    for (index, page) in layout.into_iter().enumerate() {
        let number = u32::try_from(index + 1).unwrap_or(u32::MAX);
        // Stream order is only extra information: a failure here is not fatal.
        let stream_text = page_numbers.get(index).and_then(|&source_number| {
            guard(|| stream_order_text(&doc, source_number))
                .ok()
                .and_then(Result::ok)
                .map(|raw| normalize_extracted_text(&raw))
        });
        pages.push(PdfPage {
            number,
            width: page.width,
            height: page.height,
            text: blocks_text(&page.blocks),
            blocks: page.blocks,
            stream_text,
        });
    }
    if pages.is_empty() {
        return Err(PdfParseError::NoPages);
    }

    let has_extractable_text = pages.iter().any(|page| !page.blocks.is_empty());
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

/// Text of the blocks: lines joined by newlines, blocks by blank lines.
fn blocks_text(blocks: &[TextBlock]) -> String {
    blocks
        .iter()
        .map(|block| {
            block
                .lines
                .iter()
                .map(|line| line.text.as_str())
                .collect::<Vec<_>>()
                .join("\n")
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// The page's text in content-stream order, via `pdf-extract`.
fn stream_order_text(doc: &Document, number: u32) -> Result<String, String> {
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
    use crate::test_support::{PlacedText, build_pdf, build_pdf_layout};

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
            matches!(error, PdfParseError::Malformed(_) | PdfParseError::NoPages),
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
        let bbox = BoundingBox {
            x0: 1.0,
            y0: 2.0,
            x1: 3.0,
            y1: 4.0,
        };
        let parsed = ParsedPdf {
            page_count: 1,
            pages: vec![PdfPage {
                number: 1,
                width: 595.0,
                height: 842.0,
                blocks: vec![TextBlock {
                    flow: 0,
                    bbox,
                    lines: vec![TextLine {
                        text: "Hi".into(),
                        bbox,
                    }],
                }],
                text: "Hi".into(),
                stream_text: Some("Hi".into()),
            }],
            has_extractable_text: true,
        };

        let json = serde_json::to_value(&parsed).expect("serializes");

        let bbox_json = serde_json::json!({ "x0": 1.0, "y0": 2.0, "x1": 3.0, "y1": 4.0 });
        assert_eq!(
            json,
            serde_json::json!({
                "pageCount": 1,
                "pages": [{
                    "number": 1,
                    "width": 595.0,
                    "height": 842.0,
                    "blocks": [{
                        "flow": 0,
                        "bbox": bbox_json,
                        "lines": [{ "text": "Hi", "bbox": bbox_json }]
                    }],
                    "text": "Hi",
                    "streamText": "Hi"
                }],
                "hasExtractableText": true
            })
        );
    }

    #[test]
    fn reports_page_size_and_line_positions() {
        let bytes = build_pdf(&[&["Jane Example", "Experience"]]);

        let page = &parse_pdf(&bytes).expect("parses").pages[0];

        assert_eq!((page.width, page.height), (595.0, 842.0));
        let first = &page.blocks[0].lines[0];
        assert_eq!(first.text, "Jane Example");
        // build_pdf draws the first line at x = 72 pt, baseline 72 pt from the top.
        assert!((first.bbox.x0 - 72.0).abs() < 1.0, "{:?}", first.bbox);
        assert!(
            first.bbox.y0 < 72.0 && first.bbox.y1 > 70.0,
            "{:?}",
            first.bbox
        );
    }

    #[test]
    fn two_column_cv_is_read_in_reading_order() {
        // A sidebar CV drawn in a scrambled order, as design tools often do:
        // right column first, the sidebar's lines out of order.
        let bytes = build_pdf_layout(&[&[
            PlacedText::at(320.0, 60.0, "Jane Example").sized(24.0),
            PlacedText::at(320.0, 100.0, "EXPERIENCE").sized(13.0),
            PlacedText::at(320.0, 118.0, "Senior Engineer | Acme Oy | 2022 - 2024"),
            PlacedText::at(320.0, 132.0, "Rewrote the reporting jobs in Rust, cutting"),
            PlacedText::at(
                320.0,
                146.0,
                "their run time by 40% and their cost by half.",
            ),
            PlacedText::at(320.0, 160.0, "Led a team of four engineers through the"),
            PlacedText::at(320.0, 174.0, "migration to the new data platform."),
            PlacedText::at(320.0, 202.0, "EDUCATION").sized(13.0),
            PlacedText::at(
                320.0,
                220.0,
                "MSc Computer Science | University of Helsinki",
            ),
            PlacedText::at(320.0, 234.0, "Thesis on query planning for column stores."),
            PlacedText::at(60.0, 128.0, "+358 40 123 4567"),
            PlacedText::at(60.0, 100.0, "CONTACT").sized(13.0),
            PlacedText::at(60.0, 114.0, "jane.example@example.com"),
            PlacedText::at(60.0, 142.0, "Helsinki, Finland"),
            PlacedText::at(60.0, 184.0, "Rust"),
            PlacedText::at(60.0, 170.0, "SKILLS").sized(13.0),
            PlacedText::at(60.0, 198.0, "PostgreSQL"),
            PlacedText::at(60.0, 212.0, "Docker"),
            PlacedText::at(60.0, 226.0, "Kubernetes"),
        ]]);

        let page = &parse_pdf(&bytes).expect("parses").pages[0];

        let position = |needle: &str| {
            page.text
                .find(needle)
                .unwrap_or_else(|| panic!("{needle:?} missing from {:?}", page.text))
        };
        // Each column reads top to bottom...
        assert!(position("CONTACT") < position("jane.example@example.com"));
        assert!(position("jane.example@example.com") < position("+358 40 123 4567"));
        assert!(position("+358 40 123 4567") < position("Helsinki, Finland"));
        assert!(position("SKILLS") < position("Rust\n"));
        assert!(position("Rust\n") < position("PostgreSQL"));
        assert!(position("PostgreSQL") < position("Kubernetes"));
        assert!(position("EXPERIENCE") < position("Senior Engineer"));
        assert!(position("Senior Engineer") < position("Rewrote"));
        assert!(position("Rewrote") < position("EDUCATION"));
        assert!(position("EDUCATION") < position("Thesis"));
        // No line or block mixes the two columns. (Poppler may still put
        // whole blocks of the two columns alternately when their headings
        // sit side by side; each block keeps its position for later steps.)
        for block in &page.blocks {
            let left_column = block.bbox.x1 < 300.0;
            let right_column = block.bbox.x0 >= 300.0;
            assert!(
                left_column || right_column,
                "block spans both columns: {block:?}"
            );
        }
        // The columns end up in separate flows.
        let flow_of = |needle: &str| {
            page.blocks
                .iter()
                .find(|b| b.lines.iter().any(|l| l.text.contains(needle)))
                .map(|b| b.flow)
        };
        assert_ne!(flow_of("CONTACT"), flow_of("EXPERIENCE"));
        // The stream-order view keeps the drawing order.
        let stream = page.stream_text.as_deref().expect("stream text");
        assert!(stream.find("+358").unwrap_or(usize::MAX) < stream.find("CONTACT").unwrap_or(0));
    }

    #[test]
    fn missing_pdftotext_is_a_clear_error() {
        let bytes = build_pdf(&[&["Jane Example"]]);
        let options = PdfOptions {
            pdftotext: "/nonexistent/pdftotext".into(),
            ..PdfOptions::default()
        };

        assert_eq!(
            parse_pdf_with(&bytes, &options),
            Err(PdfParseError::ReaderMissing)
        );
    }

    #[test]
    fn error_codes_are_stable() {
        assert_eq!(PdfParseError::NotPdf.code(), "not_pdf");
        assert_eq!(PdfParseError::Encrypted.code(), "encrypted_pdf");
    }
}
