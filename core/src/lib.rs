//! UI-free core library for CV Adjuster.
//!
//! The library owns the product logic (PDF parsing and CV sections now; CV
//! audit and job tailoring later). It has no web or UI code: the `server/` crate exposes
//! it over HTTP.

pub mod cv;
pub mod pdf;

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
mod util;

pub use cv::{
    Checklist, ContactField, ContactFieldCheck, CvSections, Importance, Language, Section,
    SectionBlock, SectionCheck, SectionError, SectionKind, Severity, SourceLine, Suggestion,
    SuggestionAction, split_sections,
};
pub use pdf::{
    BoundingBox, ParsedPdf, PdfOptions, PdfPage, PdfParseError, TextBlock, TextLine, parse_pdf,
    parse_pdf_with,
};
