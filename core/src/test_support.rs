//! Builds small, real PDF files in memory for tests (only compiled for
//! tests and with the `test-support` feature).

use lopdf::content::{Content, Operation};
use lopdf::{Document, Object, Stream, dictionary};

/// Builds a PDF with one page per entry; each page shows its lines top to
/// bottom in Helvetica. A page with no lines has no text at all, like a
/// scanned page.
pub fn build_pdf(pages: &[&[&str]]) -> Vec<u8> {
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
        "Encoding" => "WinAnsiEncoding",
    });
    let resources_id = doc.add_object(dictionary! {
        "Font" => dictionary! { "F1" => font_id },
    });

    let mut kids = Vec::new();
    for lines in pages {
        let mut ops = Vec::new();
        if !lines.is_empty() {
            ops.push(Operation::new("BT", vec![]));
            ops.push(Operation::new("Tf", vec!["F1".into(), 11.into()]));
            ops.push(Operation::new("TL", vec![16.into()]));
            ops.push(Operation::new("Td", vec![72.into(), 770.into()]));
            for line in *lines {
                ops.push(Operation::new("Tj", vec![Object::string_literal(*line)]));
                ops.push(Operation::new("T*", vec![]));
            }
            ops.push(Operation::new("ET", vec![]));
        }
        let encoded = Content { operations: ops }
            .encode()
            .expect("content stream encodes");
        let content_id = doc.add_object(Stream::new(dictionary! {}, encoded));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "Contents" => content_id,
        });
        kids.push(page_id.into());
    }

    let count = i64::try_from(kids.len()).expect("page count fits");
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => kids,
            "Count" => count,
            "Resources" => resources_id,
            "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
        }),
    );
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    doc.trailer.set("Root", catalog_id);

    let mut bytes = Vec::new();
    doc.save_to(&mut bytes).expect("pdf saves");
    bytes
}

/// A piece of text drawn at a fixed position, in points from the page's
/// top-left corner (`y` is the baseline).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlacedText<'a> {
    pub x: f64,
    pub y: f64,
    pub size: f64,
    pub text: &'a str,
}

impl<'a> PlacedText<'a> {
    /// Text at `(x, y)` in 10 pt Helvetica.
    pub fn at(x: f64, y: f64, text: &'a str) -> Self {
        Self {
            x,
            y,
            size: 10.0,
            text,
        }
    }

    /// The same text in another font size.
    pub fn sized(self, size: f64) -> Self {
        Self { size, ..self }
    }
}

/// Builds a one-page A4 PDF that draws `texts` in the given order (which
/// need not be reading order), in Helvetica.
pub fn build_pdf_layout(pages: &[&[PlacedText]]) -> Vec<u8> {
    const PAGE_HEIGHT: f64 = 842.0;
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
        "Encoding" => "WinAnsiEncoding",
    });
    let resources_id = doc.add_object(dictionary! {
        "Font" => dictionary! { "F1" => font_id },
    });

    let mut kids = Vec::new();
    for texts in pages {
        let mut ops = Vec::new();
        for placed in *texts {
            ops.push(Operation::new("BT", vec![]));
            ops.push(Operation::new("Tf", vec!["F1".into(), placed.size.into()]));
            let matrix = [1.0, 0.0, 0.0, 1.0, placed.x, PAGE_HEIGHT - placed.y];
            ops.push(Operation::new(
                "Tm",
                matrix.iter().map(|&v| v.into()).collect(),
            ));
            ops.push(Operation::new(
                "Tj",
                vec![Object::string_literal(placed.text)],
            ));
            ops.push(Operation::new("ET", vec![]));
        }
        let encoded = Content { operations: ops }
            .encode()
            .expect("content stream encodes");
        let content_id = doc.add_object(Stream::new(dictionary! {}, encoded));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "Contents" => content_id,
        });
        kids.push(page_id.into());
    }

    let count = i64::try_from(kids.len()).expect("page count fits");
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => kids,
            "Count" => count,
            "Resources" => resources_id,
            "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
        }),
    );
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    doc.trailer.set("Root", catalog_id);

    let mut bytes = Vec::new();
    doc.save_to(&mut bytes).expect("pdf saves");
    bytes
}
