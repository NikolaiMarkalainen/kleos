//! Parses real CVs kept in the gitignored `private/fixtures/` folder.
//!
//! Real CVs are personal data, so they are never committed. Put any number
//! of `*.pdf` files in `private/fixtures/` (at the repo root) to run these
//! checks against them; without the folder the test passes and says so.
//! The test never prints CV contents.

use std::fs;
use std::path::{Path, PathBuf};

fn private_fixtures() -> Vec<PathBuf> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../private/fixtures");
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut pdfs: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
        })
        .collect();
    pdfs.sort();
    pdfs
}

#[test]
fn real_cvs_parse_into_readable_text() {
    let pdfs = private_fixtures();
    if pdfs.is_empty() {
        eprintln!("no PDFs in private/fixtures/; skipping real-CV checks");
        return;
    }

    for path in pdfs {
        let name = path.file_name().map_or_else(
            || path.display().to_string(),
            |n| n.to_string_lossy().into_owned(),
        );
        let bytes = fs::read(&path).expect("fixture is readable");

        let parsed = cv_core::parse_pdf(&bytes)
            .unwrap_or_else(|error| panic!("{name}: failed to parse: {error}"));

        assert!(parsed.page_count >= 1, "{name}: no pages");
        assert!(parsed.has_extractable_text, "{name}: no extractable text");
        let text = parsed.full_text();
        assert!(
            text.split_whitespace().count() >= 50,
            "{name}: suspiciously little text extracted"
        );
        assert!(
            !text.contains('\u{FFFD}'),
            "{name}: text has unreadable (replacement) characters"
        );
        assert!(
            text.contains('@'),
            "{name}: no email address found in the text"
        );
        let cv = cv_core::split_sections(&parsed, cv_core::Language::En)
            .unwrap_or_else(|error| panic!("{name}: failed to split sections: {error}"));
        assert!(
            cv.sections.len() >= 2,
            "{name}: found only {} section(s)",
            cv.sections.len()
        );
    }
}
