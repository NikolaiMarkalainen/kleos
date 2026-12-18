//! Prints the text `parse_pdf` extracts from a PDF, page by page, then the
//! sections `split_sections` finds in it.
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
            print_sections(&parsed)
        }
        Err(error) => {
            eprintln!("could not parse {path}: {error} ({})", error.code());
            ExitCode::FAILURE
        }
    }
}

fn print_sections(parsed: &cv_core::ParsedPdf) -> ExitCode {
    let cv = match cv_core::split_sections(parsed, cv_core::Language::En) {
        Ok(cv) => cv,
        Err(error) => {
            eprintln!("could not split sections: {error}");
            return ExitCode::FAILURE;
        }
    };
    println!("===== sections (ruleset v{}) =====", cv.ruleset_version);
    let header_lines: usize = cv.header.iter().map(|b| b.lines.len()).sum();
    println!("header: {header_lines} line(s)");
    for section in &cv.sections {
        let lines: usize = section.blocks.iter().map(|b| b.lines.len()).sum();
        let standard = if section.standard_heading {
            ""
        } else {
            ", non-standard heading"
        };
        println!(
            "{:?}: \"{}\" ({} block(s), {lines} line(s){standard})",
            section.kind,
            section.heading.text,
            section.blocks.len()
        );
    }
    for suggestion in &cv.suggestions {
        // Rule ids and severities only: some findings quote CV lines.
        println!(
            "suggestion: {:?} {}",
            suggestion.severity, suggestion.rule_id
        );
    }
    ExitCode::SUCCESS
}
