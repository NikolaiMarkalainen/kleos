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

/// Whether `text` contains `phrase` as whole words, ignoring case and
/// collapsing runs of whitespace: "Date  of birth:" contains "date of
/// birth", but "Reborn" does not contain "born".
pub(crate) fn contains_phrase(text: &str, phrase: &str) -> bool {
    let text = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    let phrase = phrase
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    if phrase.is_empty() {
        return false;
    }
    let is_word_char = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
    text.match_indices(&phrase).any(|(start, found)| {
        let before = text[..start].chars().next_back();
        let after = text[start + found.len()..].chars().next();
        let first = phrase.chars().next();
        let last = phrase.chars().next_back();
        // A boundary is only needed where the phrase itself starts or ends
        // with a letter or digit ("d.o.b" may be followed by ":").
        (!is_word_char(first) || !is_word_char(before))
            && (!is_word_char(last) || !is_word_char(after))
    })
}

/// Joins text that a PDF wrapped over several lines into one line: line
/// breaks and runs of whitespace become single spaces, and a word split
/// with a hyphen at a line end ("develop-" + "ment") is joined up. A hyphen
/// before a capital or a digit is kept ("Rust-" + "Python" stays
/// "Rust-Python").
pub(crate) fn join_wrapped(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if line.is_empty() {
            continue;
        }
        if !out.is_empty() {
            let split_word = out
                .strip_suffix('-')
                .is_some_and(|stem| stem.ends_with(char::is_alphabetic))
                && line.starts_with(char::is_lowercase);
            if split_word {
                out.pop();
            } else if out.ends_with('-') || out.ends_with('/') {
                // "Rust-" + "Python", "CI/" + "CD": no space.
            } else {
                out.push(' ');
            }
        }
        out.push_str(&line);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::{contains_phrase, join_wrapped, normalize_extracted_text, normalize_heading};

    #[test]
    fn joins_wrapped_lines() {
        assert_eq!(
            join_wrapped("Built the billing\n  service in   Rust"),
            "Built the billing service in Rust"
        );
        assert_eq!(
            join_wrapped("Led develop-\nment of the app"),
            "Led development of the app"
        );
        assert_eq!(join_wrapped("Rust-\nPython bridge"), "Rust-Python bridge");
        assert_eq!(join_wrapped("one\r\n\r\ntwo"), "one two");
        assert_eq!(join_wrapped("no breaks"), "no breaks");
    }

    #[test]
    fn matches_whole_phrases_only() {
        assert!(contains_phrase("Date  of Birth: 1.1.1990", "date of birth"));
        assert!(contains_phrase("Syntymäaika 1.1.1990", "syntymäaika"));
        assert!(contains_phrase("D.O.B: 1990", "d.o.b"));
        assert!(contains_phrase("Helsinki, Finland", "finland"));
        assert!(contains_phrase("Lives in New York", "new york"));
        assert!(!contains_phrase("Reborn", "born"));
        assert!(!contains_phrase("UKKO Oy", "uk"));
        assert!(!contains_phrase("Helsinkiläinen", "helsinki"));
        assert!(!contains_phrase("anything", ""));
    }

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
