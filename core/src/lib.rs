//! UI-free core library for CV Adjuster.
//!
//! The library owns the product logic (PDF parsing now; CV audit and job
//! tailoring later). It has no web or UI code: the `server/` crate exposes
//! it over HTTP.

pub mod pdf;

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
mod util;

pub use pdf::{
    BoundingBox, ParsedPdf, PdfOptions, PdfPage, PdfParseError, TextBlock, TextLine, parse_pdf,
    parse_pdf_with,
};
