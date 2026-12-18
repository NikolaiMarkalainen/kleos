//! Prints the text `parse_pdf` extracts from a PDF, page by page.
//!
//! Usage (from the repo root):
//! `cargo run -p cv-adjuster-core --example extract_text -- path/to/cv.pdf`
//!
//! A local developer tool: it prints CV contents to your terminal only.

use std::process::ExitCode;

fn main() -> ExitCode {
    let Some(path) = std::env::args().nth(1) else {
        eprintln!("usage: extract_text <file.pdf>");
        return ExitCode::FAILURE;
    };
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) => {
            eprintln!("could not read {path}: {error}");
            return ExitCode::FAILURE;
        }
    };
    match cv_core::parse_pdf(&bytes) {
        Ok(parsed) => {
            println!(
                "pages: {}, has extractable text: {}",
                parsed.page_count, parsed.has_extractable_text
            );
            for page in &parsed.pages {
                println!("===== page {} =====\n{}", page.number, page.text);
            }
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("could not parse {path}: {error} ({})", error.code());
            ExitCode::FAILURE
        }
    }
}
