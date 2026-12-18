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

#[cfg(test)]
mod tests {
    use super::normalize_extracted_text;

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
