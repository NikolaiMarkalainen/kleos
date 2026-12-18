//! Splitting a CV into its sections.
//!
//! [`split_sections`] walks the parsed PDF's lines in reading order and
//! starts a new section at every heading:
//! - a **standard heading** is one listed in the heading ruleset
//!   (`data/section_headings.json`, English and Finnish), such as
//!   "Experience" or "TYÖKOKEMUS";
//! - a **non-standard heading** is a short ALL-CAPS line, standing alone in
//!   its block and taller than the page's usual line (a bigger font), after
//!   the first standard heading. It becomes a section of
//!   kind [`SectionKind::Other`], and a suggestion says ATS software may not
//!   recognize it.
//!
//! Lines before the first heading form the header (usually name and
//! contact details). Recommended sections the CV lacks (summary,
//! experience, education, skills) come back as suggestions to add them.
//!
//! This is plain text matching, no AI: every line stays exactly as it is in
//! the PDF, with its page and position.

mod headings;

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::pdf::{BoundingBox, ParsedPdf, TextBlock};

/// Most words a non-standard heading may have.
const MAX_HEADING_WORDS: usize = 4;
/// A non-standard heading's line must be at least this much taller than the
/// page's median line (line height follows font size).
const HEADING_HEIGHT_RATIO: f64 = 1.15;

/// What a section is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SectionKind {
    Summary,
    Experience,
    Education,
    Skills,
    Contact,
    Projects,
    Languages,
    Certifications,
    Awards,
    Volunteering,
    Interests,
    References,
    /// A heading the ruleset does not know.
    Other,
}

/// A CV split into sections.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CvSections {
    /// Version of the heading ruleset used.
    pub ruleset_version: u32,
    /// Blocks before the first heading: usually the name and contact details.
    pub header: Vec<SectionBlock>,
    /// The sections in reading order.
    pub sections: Vec<Section>,
    /// Suggested changes to the CV's sections.
    pub suggestions: Vec<SectionSuggestion>,
}

/// One section of the CV.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Section {
    pub kind: SectionKind,
    /// The heading line, as written in the CV.
    pub heading: SourceLine,
    /// Whether the heading is one ATS software commonly recognizes.
    pub standard_heading: bool,
    /// The section's content, in blocks (paragraphs, entries, lists).
    pub blocks: Vec<SectionBlock>,
}

/// Lines that belong together within a section.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SectionBlock {
    pub lines: Vec<SourceLine>,
}

/// A line of the CV exactly as extracted, with where it is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceLine {
    /// Page number, starting at 1.
    pub page: u32,
    pub text: String,
    pub bbox: BoundingBox,
}

/// A suggested change to the CV's sections.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum SectionSuggestion {
    /// A section most CVs have is missing.
    AddSection { kind: SectionKind },
    /// A heading ATS software may not recognize; a standard name would be
    /// safer.
    RenameHeading { heading: String, page: u32 },
}

/// Why sections could not be found.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum SectionError {
    /// The built-in heading ruleset is broken (a bug, caught by tests).
    #[error("the section heading ruleset is invalid: {0}")]
    InvalidRuleset(String),
}

/// Splits a parsed CV into sections (see the module documentation).
///
/// # Errors
/// Only if the built-in heading ruleset is invalid.
pub fn split_sections(pdf: &ParsedPdf) -> Result<CvSections, SectionError> {
    let rules = headings::rules()?;
    let mut header: Vec<SectionBlock> = Vec::new();
    let mut sections: Vec<Section> = Vec::new();

    for page in &pdf.pages {
        let usual_height = median_line_height(&page.blocks);
        for block in &page.blocks {
            // A heading splits its block: lines after it start a new block.
            let mut open_block = false;
            for (index, line) in block.lines.iter().enumerate() {
                let source = SourceLine {
                    page: page.number,
                    text: line.text.clone(),
                    bbox: line.bbox,
                };
                let heading = match rules.kind_of(&line.text) {
                    Some(kind) => Some((kind, true)),
                    None if !sections.is_empty()
                        && is_unknown_heading(block, index, usual_height) =>
                    {
                        Some((SectionKind::Other, false))
                    }
                    None => None,
                };
                if let Some((kind, standard_heading)) = heading {
                    sections.push(Section {
                        kind,
                        heading: source,
                        standard_heading,
                        blocks: Vec::new(),
                    });
                    open_block = false;
                    continue;
                }
                let target = match sections.last_mut() {
                    Some(section) => &mut section.blocks,
                    None => &mut header,
                };
                match target.last_mut() {
                    Some(current) if open_block => current.lines.push(source),
                    _ => target.push(SectionBlock {
                        lines: vec![source],
                    }),
                }
                open_block = true;
            }
        }
    }

    let mut suggestions: Vec<SectionSuggestion> = rules
        .recommended
        .iter()
        .filter(|kind| !sections.iter().any(|s| s.kind == **kind))
        .map(|&kind| SectionSuggestion::AddSection { kind })
        .collect();
    suggestions.extend(sections.iter().filter(|s| !s.standard_heading).map(|s| {
        SectionSuggestion::RenameHeading {
            heading: s.heading.text.clone(),
            page: s.heading.page,
        }
    }));

    Ok(CvSections {
        ruleset_version: rules.version,
        header,
        sections,
        suggestions,
    })
}

/// Median height of the page's lines, in points.
fn median_line_height(blocks: &[TextBlock]) -> f64 {
    let mut heights: Vec<f64> = blocks
        .iter()
        .flat_map(|b| &b.lines)
        .map(|l| l.bbox.y1 - l.bbox.y0)
        .collect();
    heights.sort_by(f64::total_cmp);
    heights.get(heights.len() / 2).copied().unwrap_or(0.0)
}

/// Whether line `index` of `block` looks like a heading the ruleset does not
/// know: alone in its block, in a bigger font than usual, short, ALL CAPS,
/// and not contact details or a date.
fn is_unknown_heading(block: &TextBlock, index: usize, usual_height: f64) -> bool {
    let Some(line) = block.lines.get(index) else {
        return false;
    };
    let text = line.text.trim();
    let letters: Vec<char> = text.chars().filter(|c| c.is_alphabetic()).collect();
    let height = line.bbox.y1 - line.bbox.y0;
    block.lines.len() == 1
        && height >= HEADING_HEIGHT_RATIO * usual_height
        && letters.len() >= 3
        && letters.iter().all(|c| !c.is_lowercase())
        && text.split_whitespace().count() <= MAX_HEADING_WORDS
        && !text.contains(|c: char| c.is_ascii_digit() || "@,.|/:".contains(c))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pdf::{PdfPage, TextLine};

    /// A one-page parsed PDF; each inner slice is a block of lines. Lines
    /// are 10 pt tall; a line starting with `^` is 14 pt (a bigger font).
    fn pdf(blocks: &[&[&str]]) -> ParsedPdf {
        let mut y = 50.0;
        let blocks = blocks
            .iter()
            .map(|lines| {
                let lines: Vec<TextLine> = lines
                    .iter()
                    .map(|text| {
                        let (text, height) = match text.strip_prefix('^') {
                            Some(big) => (big, 14.0),
                            None => (*text, 10.0),
                        };
                        y += height + 4.0;
                        TextLine {
                            text: text.to_string(),
                            bbox: BoundingBox {
                                x0: 60.0,
                                y0: y - height,
                                x1: 300.0,
                                y1: y,
                            },
                        }
                    })
                    .collect();
                TextBlock {
                    flow: 0,
                    bbox: BoundingBox::default(),
                    lines,
                }
            })
            .collect();
        ParsedPdf {
            page_count: 1,
            pages: vec![PdfPage {
                number: 1,
                width: 595.0,
                height: 842.0,
                blocks,
                text: String::new(),
                stream_text: None,
            }],
            has_extractable_text: true,
        }
    }

    fn texts(blocks: &[SectionBlock]) -> Vec<Vec<&str>> {
        blocks
            .iter()
            .map(|b| b.lines.iter().map(|l| l.text.as_str()).collect())
            .collect()
    }

    fn kinds(cv: &CvSections) -> Vec<SectionKind> {
        cv.sections.iter().map(|s| s.kind).collect()
    }

    #[test]
    fn splits_an_english_cv_into_sections() {
        let cv = split_sections(&pdf(&[
            &["Jane Example", "jane@example.com | +358 40 123 4567"],
            &["Summary"],
            &["Backend engineer with six years of experience."],
            &["WORK EXPERIENCE"],
            &[
                "Senior Engineer | Acme Oy | 2022 - 2024",
                "Rewrote the reporting jobs.",
            ],
            &["Engineer | Example Ltd | 2019 - 2022"],
            &["Education"],
            &["MSc Computer Science, University of Helsinki"],
            &["Skills"],
            &["Rust", "PostgreSQL"],
        ]))
        .expect("splits");

        assert_eq!(
            texts(&cv.header),
            [vec!["Jane Example", "jane@example.com | +358 40 123 4567"]]
        );
        assert_eq!(
            kinds(&cv),
            [
                SectionKind::Summary,
                SectionKind::Experience,
                SectionKind::Education,
                SectionKind::Skills
            ]
        );
        let experience = &cv.sections[1];
        assert_eq!(experience.heading.text, "WORK EXPERIENCE");
        assert!(experience.standard_heading);
        assert_eq!(
            texts(&experience.blocks),
            [
                vec![
                    "Senior Engineer | Acme Oy | 2022 - 2024",
                    "Rewrote the reporting jobs."
                ],
                vec!["Engineer | Example Ltd | 2019 - 2022"],
            ]
        );
        assert!(cv.suggestions.is_empty(), "{:?}", cv.suggestions);
    }

    #[test]
    fn recognizes_finnish_headings() {
        let cv = split_sections(&pdf(&[
            &["Matti Meikäläinen"],
            &["YHTEYSTIEDOT"],
            &["matti@example.com"],
            &["KUVAUS"],
            &["Ohjelmistokehittäjä."],
            &["TYÖKOKEMUS"],
            &["Kehittäjä | Esimerkki Oy | 2020-2023"],
            &["KOULUTUS"],
            &["Insinööri (AMK)"],
            &["OSAAMINEN"],
            &["Rust"],
        ]))
        .expect("splits");

        assert_eq!(
            kinds(&cv),
            [
                SectionKind::Contact,
                SectionKind::Summary,
                SectionKind::Experience,
                SectionKind::Education,
                SectionKind::Skills
            ]
        );
        assert!(cv.suggestions.is_empty(), "{:?}", cv.suggestions);
    }

    #[test]
    fn heading_inside_a_block_splits_it() {
        let cv = split_sections(&pdf(&[&[
            "Jane Example",
            "Skills",
            "Rust",
            "Education",
            "MSc",
        ]]))
        .expect("splits");

        assert_eq!(texts(&cv.header), [vec!["Jane Example"]]);
        assert_eq!(kinds(&cv), [SectionKind::Skills, SectionKind::Education]);
        assert_eq!(texts(&cv.sections[0].blocks), [vec!["Rust"]]);
        assert_eq!(texts(&cv.sections[1].blocks), [vec!["MSc"]]);
    }

    #[test]
    fn suggests_missing_recommended_sections() {
        let cv = split_sections(&pdf(&[
            &["Jane Example"],
            &["Experience"],
            &["Senior Engineer | Acme Oy"],
        ]))
        .expect("splits");

        assert_eq!(
            cv.suggestions,
            [
                SectionSuggestion::AddSection {
                    kind: SectionKind::Summary
                },
                SectionSuggestion::AddSection {
                    kind: SectionKind::Education
                },
                SectionSuggestion::AddSection {
                    kind: SectionKind::Skills
                },
            ]
        );
    }

    #[test]
    fn unknown_all_caps_heading_becomes_other_section() {
        let cv = split_sections(&pdf(&[
            &["JANE EXAMPLE"],
            &["Experience"],
            &["Senior Engineer | Acme Oy"],
            &["^MY JOURNEY"],
            &["Started coding at twelve."],
        ]))
        .expect("splits");

        // The all-caps name before the first heading stays in the header.
        assert_eq!(texts(&cv.header), [vec!["JANE EXAMPLE"]]);
        assert_eq!(kinds(&cv), [SectionKind::Experience, SectionKind::Other]);
        assert!(!cv.sections[1].standard_heading);
        assert!(cv.suggestions.contains(&SectionSuggestion::RenameHeading {
            heading: "MY JOURNEY".into(),
            page: 1
        }));
    }

    #[test]
    fn content_lines_are_not_mistaken_for_headings() {
        let cv = split_sections(&pdf(&[
            &["Jane Example"],
            &["^Skills"],
            &["SQL"],
            &["AWS, GCP"],
            &["HELSINKI | FINLAND"],
            &["IBM 2020"],
            &["Built the CI pipeline for twelve services"],
        ]))
        .expect("splits");

        assert_eq!(kinds(&cv), [SectionKind::Skills]);
        assert_eq!(cv.sections[0].blocks.len(), 5);
        // "SQL" is ALL CAPS and alone in its block, but in the usual font
        // size, so it stays content.
        assert!(
            cv.suggestions
                .iter()
                .all(|s| !matches!(s, SectionSuggestion::RenameHeading { .. }))
        );
    }

    #[test]
    fn keeps_page_and_position_of_every_line() {
        let cv = split_sections(&pdf(&[&["Jane"], &["Skills"], &["Rust"]])).expect("splits");

        let rust = &cv.sections[0].blocks[0].lines[0];
        assert_eq!(rust.page, 1);
        assert_eq!(rust.text, "Rust");
        assert!(rust.bbox.y1 > cv.sections[0].heading.bbox.y1);
    }

    #[test]
    fn serializes_kinds_and_suggestions_in_snake_case() {
        let suggestion = SectionSuggestion::AddSection {
            kind: SectionKind::Summary,
        };

        let json = serde_json::to_value(&suggestion).expect("serializes");

        assert_eq!(
            json,
            serde_json::json!({ "type": "add_section", "kind": "summary" })
        );
    }
}
