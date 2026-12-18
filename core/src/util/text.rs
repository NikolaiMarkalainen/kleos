//! Text clean-up helpers.

/// Tidies text extracted from a PDF so it is stable to compare and search.
///
/// Unifies line endings to `\n`, trims whitespace at both ends of every line,
/// collapses runs of blank lines into one, and drops leading and trailing
/// blank lines. Words and their order are never changed.
pub(crate) fn normalize_extracted_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut pending_blank = false;
    for line in input.replace("\r\n", "\n").replace('\r', "\n").lines() {
        let line = line.trim();
        if line.is_empty() {
            pending_blank = !out.is_empty();
            continue;
        }
        if !out.is_empty() {
            out.push('\n');
            if pending_blank {
                out.push('\n');
            }
        }
        out.push_str(line);
        pending_blank = false;
    }
    out
}

/// Normalizes a possible section heading for lookup: lowercase, `&` as
/// "and", no leading or trailing punctuation or bullets, single spaces, and
/// letters spaced out for style ("E X P E R I E N C E") joined up.
pub(crate) fn normalize_heading(text: &str) -> String {
    let lower = text.to_lowercase().replace('&', " and ");
    let trimmed = lower.trim_matches(|c: char| !c.is_alphanumeric());
    let words: Vec<&str> = trimmed.split_whitespace().collect();
    let spaced_out = words.len() >= 3 && words.iter().all(|w| w.chars().count() == 1);
    if spaced_out {
        words.concat()
    } else {
        words.join(" ")
    }
}

#[cfg(test)]
mod tests {
    use super::{normalize_extracted_text, normalize_heading};

    #[test]
    fn normalizes_headings() {
        assert_eq!(normalize_heading("  WORK EXPERIENCE: "), "work experience");
        assert_eq!(normalize_heading("• Skills"), "skills");
        assert_eq!(normalize_heading("TYÖKOKEMUS"), "työkokemus");
        assert_eq!(
            normalize_heading("Hobbies & Interests"),
            "hobbies and interests"
        );
        assert_eq!(normalize_heading("E X P E R I E N C E"), "experience");
        assert_eq!(normalize_heading("C++ / Java"), "c++ / java");
        assert_eq!(normalize_heading("---"), "");
    }

    #[test]
    fn trims_lines_and_collapses_blank_runs() {
        let raw = "\n\n  Jane Example  \r\n\r\n\n\n Experience\t\nLine two   \n\n";
        assert_eq!(
            normalize_extracted_text(raw),
            "Jane Example\n\nExperience\nLine two"
        );
    }

    #[test]
    fn whitespace_only_becomes_empty() {
        assert_eq!(normalize_extracted_text(" \n\t\r\n "), "");
    }

    #[test]
    fn keeps_inner_spacing_of_a_line() {
        assert_eq!(normalize_extracted_text("a  b"), "a  b");
    }
}
