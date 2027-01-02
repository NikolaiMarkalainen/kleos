//! Splitting a CV into its sections, and checking what it has and lacks.
//!
//! [`split_sections`] walks the parsed PDF's lines in reading order and
//! starts a new section at every heading:
//! - a **standard heading** is one listed in the ruleset
//!   (`data/cv_structure.json`, English and Finnish), such as
//!   "Experience" or "TYÖKOKEMUS";
//! - a **non-standard heading** is a short ALL-CAPS line, standing alone in
//!   its block and taller than the page's usual line (a bigger font), after
//!   the first standard heading. It becomes a section of
//!   kind [`SectionKind::Other`].
//!
//! Lines before the first heading form the header (usually name and
//! contact details).
//!
//! The result also carries:
//! - a [`Checklist`]: for every section kind and contact detail the ruleset
//!   knows, how important it is and whether the CV has it;
//! - [`Suggestion`]s, each with a severity and feedback (what, why, how to
//!   fix) in the requested [`Language`]: missing required and recommended
//!   sections and contact details, non-standard headings, and content a CV
//!   should leave out (an identity code, date of birth, ...).
//!
//! This is plain text matching, no AI: every line stays exactly as it is in
//! the PDF, with its page and position.

mod content;
mod entry;
mod extract;
mod improve;
mod job_match;
mod letter;
mod profile;
mod projects;
mod ruleset;
mod translate;
mod trends;

pub use content::{
    Certification, ContactDetails, ContentFinding, CvContent, EducationEntry, ExperienceEntry,
    LanguageSkill, OtherSection, Project, RemovedValue, SkillGroup,
};
pub use entry::{EntryRequest, EntryRewrite, EntryText, rewrite_entry};
pub use extract::{ExtractError, Extraction, MAX_CV_CHARS, extract_content};
pub use improve::{
    Answer, ImproveError, ImproveOptions, Improvement, Proposal, ProposalQuestion, RejectReason,
    RejectedProposal, improve_content,
};
pub use job_match::{JobKeyword, JobMatch, Keyword, KeywordImportance, KeywordKind, MAX_JOB_CHARS};
pub use letter::{CoverLetters, Letter, LetterRequest, write_letters};
pub use profile::{Profile, ProfileRequest, write_profile};
pub use projects::{
    MAX_REPOS, ProjectDescription, ProjectDescriptions, RepoFile, RepoSource, describe_projects,
};
pub use translate::{TextItem, TranslatedItem, Translation, translate_texts};
pub use trends::{IdeaFit, SkillIdea, Trends, TrendsError, suggest_skills};

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::pdf::{BoundingBox, ParsedPdf, TextBlock, TextLine};
use crate::util::contact;
use crate::util::personal::has_finnish_personal_id;
use crate::util::text::contains_phrase;
use ruleset::{Detector, Feedback, Ruleset};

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

/// The language feedback is written in.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Language {
    #[default]
    En,
    Fi,
}

impl Language {
    /// Every supported language.
    pub const ALL: [Language; 2] = [Language::En, Language::Fi];
}

/// How much a CV needs something.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Importance {
    /// Expected in every CV; missing it is a critical finding.
    Required,
    /// Most CVs should have it; missing it is a warning.
    Recommended,
    /// Nice to have, depending on the person and the job; never a finding.
    Optional,
}

/// How urgent a finding is, most urgent first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Critical,
    Warning,
    Suggestion,
}

/// A contact detail a CV can include.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContactField {
    Email,
    Phone,
    /// A city or country from the ruleset's list, in the header or contact
    /// section.
    Location,
    /// A LinkedIn profile address (`linkedin.com/in/...`).
    Linkedin,
    /// A personal website, portfolio or code profile (e.g. GitHub).
    Website,
}

/// A CV split into sections.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CvSections {
    /// Version of the ruleset used.
    pub ruleset_version: u32,
    /// The language of the feedback texts.
    pub language: Language,
    /// Blocks before the first heading: usually the name and contact details.
    pub header: Vec<SectionBlock>,
    /// The sections in reading order.
    pub sections: Vec<Section>,
    /// What the CV has and lacks, item by item.
    pub checklist: Checklist,
    /// Findings with feedback, most severe first.
    pub suggestions: Vec<Suggestion>,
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

/// What a CV is expected to contain, and whether this one has it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Checklist {
    /// Every section kind the ruleset knows, in ruleset order.
    pub sections: Vec<SectionCheck>,
    /// Every contact detail the ruleset looks for, in ruleset order.
    pub contact_fields: Vec<ContactFieldCheck>,
}

/// Whether the CV has a section of this kind.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SectionCheck {
    pub kind: SectionKind,
    pub importance: Importance,
    pub present: bool,
}

/// Whether the CV contains this contact detail.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactFieldCheck {
    pub field: ContactField,
    pub importance: Importance,
    pub present: bool,
    /// The first page it appears on, when present.
    pub page: Option<u32>,
}

/// A finding about the CV, with feedback for the person who wrote it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    /// What to change, and where.
    #[serde(flatten)]
    pub action: SuggestionAction,
    /// Stable id of the rule behind it, e.g. `missing_section.skills`.
    pub rule_id: String,
    pub severity: Severity,
    /// Short statement of what to do.
    pub title: String,
    /// Why it matters.
    pub why: String,
    /// How to fix it.
    pub fix: String,
}

/// The change a [`Suggestion`] asks for.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum SuggestionAction {
    /// A required or recommended section is missing.
    AddSection {
        kind: SectionKind,
        importance: Importance,
    },
    /// A required or recommended contact detail is missing.
    AddContactField {
        field: ContactField,
        importance: Importance,
    },
    /// A heading ATS software may not recognize; a standard name would be
    /// safer.
    RenameHeading { heading: String, page: u32 },
    /// A line with something a CV should leave out.
    RemoveContent { page: u32, text: String },
}

/// Why sections could not be found.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum SectionError {
    /// The built-in ruleset is broken (a bug, caught by tests).
    #[error("the CV structure ruleset is invalid: {0}")]
    InvalidRuleset(String),
}

/// Splits a parsed CV into sections and checks it (see the module
/// documentation), with feedback in `language`.
///
/// # Errors
/// Only if the built-in ruleset is invalid.
pub fn split_sections(pdf: &ParsedPdf, language: Language) -> Result<CvSections, SectionError> {
    let rules = ruleset::rules()?;
    let (header, sections) = split(pdf, rules);
    let checklist = checklist(rules, &header, &sections);
    let suggestions = suggestions(rules, language, &checklist, &header, &sections)?;
    Ok(CvSections {
        ruleset_version: rules.version,
        language,
        header,
        sections,
        checklist,
        suggestions,
    })
}

/// The header blocks and the sections, in reading order.
fn split(pdf: &ParsedPdf, rules: &Ruleset) -> (Vec<SectionBlock>, Vec<Section>) {
    let mut header: Vec<SectionBlock> = Vec::new();
    let mut sections: Vec<Section> = Vec::new();

    let pages: Vec<(u32, Vec<TextBlock>)> = pdf
        .pages
        .iter()
        .map(|page| (page.number, join_headings(&page.blocks, rules)))
        .collect();
    let side_headings = has_side_headings(&pages, rules);
    for (page_number, page_blocks) in &pages {
        let usual_height = median_line_height(page_blocks);
        let blocks = if side_headings {
            by_row(page_blocks, rules)
        } else {
            page_blocks.clone()
        };
        for block in &blocks {
            // A heading splits its block: lines after it start a new block.
            let mut open_block = false;
            for (index, line) in block.lines.iter().enumerate() {
                let source = SourceLine {
                    page: *page_number,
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
    (header, sections)
}

fn checklist(rules: &Ruleset, header: &[SectionBlock], sections: &[Section]) -> Checklist {
    // Contact details count anywhere except in the references, which hold
    // other people's details.
    let own_lines: Vec<&SourceLine> = block_lines(header)
        .chain(
            sections
                .iter()
                .filter(|s| s.kind != SectionKind::References)
                .flat_map(section_lines),
        )
        .collect();
    // A location counts only where contact details go: the header (minus
    // its first line, usually the name, which may also be a place name) and
    // the contact section.
    let contact_lines: Vec<&SourceLine> = block_lines(header)
        .skip(1)
        .chain(
            sections
                .iter()
                .filter(|s| s.kind == SectionKind::Contact)
                .flat_map(|s| block_lines(&s.blocks)),
        )
        .collect();

    Checklist {
        sections: rules
            .sections
            .iter()
            .map(|rule| SectionCheck {
                kind: rule.kind,
                importance: rule.importance,
                present: sections.iter().any(|s| s.kind == rule.kind),
            })
            .collect(),
        contact_fields: rules
            .contact_fields
            .iter()
            .map(|rule| {
                let lines = match rule.field {
                    ContactField::Location => &contact_lines,
                    _ => &own_lines,
                };
                let page = lines
                    .iter()
                    .filter(|line| field_in(rule.field, &line.text, &rules.places))
                    .map(|line| line.page)
                    .min();
                ContactFieldCheck {
                    field: rule.field,
                    importance: rule.importance,
                    present: page.is_some(),
                    page,
                }
            })
            .collect(),
    }
}

fn suggestions(
    rules: &Ruleset,
    language: Language,
    checklist: &Checklist,
    header: &[SectionBlock],
    sections: &[Section],
) -> Result<Vec<Suggestion>, SectionError> {
    let mut out = Vec::new();

    for (check, rule) in checklist.sections.iter().zip(&rules.sections) {
        if let (false, Some(severity), Some(feedback)) = (
            check.present,
            missing_severity(check.importance),
            &rule.feedback,
        ) {
            let action = SuggestionAction::AddSection {
                kind: check.kind,
                importance: check.importance,
            };
            let id = format!("missing_section.{}", snake_name(&check.kind));
            out.push(suggestion(action, id, severity, feedback, language, None)?);
        }
    }
    for (check, rule) in checklist.contact_fields.iter().zip(&rules.contact_fields) {
        if let (false, Some(severity), Some(feedback)) = (
            check.present,
            missing_severity(check.importance),
            &rule.feedback,
        ) {
            let action = SuggestionAction::AddContactField {
                field: check.field,
                importance: check.importance,
            };
            let id = format!("missing_contact.{}", snake_name(&check.field));
            out.push(suggestion(action, id, severity, feedback, language, None)?);
        }
    }
    for section in sections.iter().filter(|s| !s.standard_heading) {
        let action = SuggestionAction::RenameHeading {
            heading: section.heading.text.clone(),
            page: section.heading.page,
        };
        out.push(suggestion(
            action,
            "non_standard_heading".into(),
            Severity::Warning,
            &rules.non_standard_heading,
            language,
            Some(&section.heading.text),
        )?);
    }

    // Each line on its own, plus each heading read together with its first
    // line, so "References" + "Available upon request" is caught too.
    let mut candidates: Vec<(String, &SourceLine)> = block_lines(header)
        .chain(sections.iter().flat_map(section_lines))
        .map(|line| (line.text.clone(), line))
        .collect();
    for section in sections {
        if let Some(first) = block_lines(&section.blocks).next() {
            candidates.push((format!("{} {}", section.heading.text, first.text), first));
        }
    }
    for rule in &rules.unwanted {
        let mut reported: Vec<&SourceLine> = Vec::new();
        for (text, line) in &candidates {
            let found = match &rule.detector {
                Detector::Phrases(phrases) => phrases.iter().any(|p| contains_phrase(text, p)),
                Detector::FinnishPersonalId => has_finnish_personal_id(text),
            };
            if found && !reported.contains(line) {
                reported.push(line);
                let action = SuggestionAction::RemoveContent {
                    page: line.page,
                    text: line.text.clone(),
                };
                out.push(suggestion(
                    action,
                    format!("unwanted.{}", rule.id),
                    rule.severity,
                    &rule.feedback,
                    language,
                    None,
                )?);
            }
        }
    }

    // Stable: equal severities keep the order above.
    out.sort_by_key(|s| s.severity);
    Ok(out)
}

/// Whether `text` contains the contact detail `field`; a location is one of
/// `places`.
fn field_in(field: ContactField, text: &str, places: &[String]) -> bool {
    match field {
        ContactField::Email => contact::has_email(text),
        ContactField::Phone => contact::has_phone(text),
        ContactField::Linkedin => contact::has_linkedin(text),
        ContactField::Website => contact::has_website(text),
        ContactField::Location => places.iter().any(|place| contains_phrase(text, place)),
    }
}

/// The severity of a missing item, or `None` if missing it is fine.
fn missing_severity(importance: Importance) -> Option<Severity> {
    match importance {
        Importance::Required => Some(Severity::Critical),
        Importance::Recommended => Some(Severity::Warning),
        Importance::Optional => None,
    }
}

/// Builds a suggestion from its feedback in `language`, with `{heading}`
/// filled in.
fn suggestion(
    action: SuggestionAction,
    rule_id: String,
    severity: Severity,
    feedback: &Feedback,
    language: Language,
    heading: Option<&str>,
) -> Result<Suggestion, SectionError> {
    let text = feedback.text(language).ok_or_else(|| {
        SectionError::InvalidRuleset(format!("{rule_id} has no {language:?} feedback"))
    })?;
    let fill = |s: &str| match heading {
        Some(heading) => s.replace("{heading}", heading),
        None => s.to_string(),
    };
    Ok(Suggestion {
        action,
        rule_id,
        severity,
        title: fill(&text.title),
        why: fill(&text.why),
        fix: fill(&text.fix),
    })
}

/// The snake_case name serde gives a unit enum variant.
fn snake_name(value: &impl Serialize) -> String {
    serde_json::to_value(value)
        .ok()
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_default()
}

/// Puts a heading that a narrow column wrapped over two lines ("TEKNINEN" +
/// "OSAAMINEN") back on one, at the place of its first line.
fn join_headings(blocks: &[TextBlock], rules: &Ruleset) -> Vec<TextBlock> {
    let mut out: Vec<TextBlock> = Vec::new();
    for block in blocks {
        let mut lines: Vec<TextLine> = Vec::new();
        for line in &block.lines {
            let earlier = out.last_mut().and_then(|b| b.lines.last_mut());
            if let Some(previous) = lines.last_mut().or(earlier) {
                let joined = format!("{} {}", previous.text.trim(), line.text.trim());
                let height = previous.bbox.y1 - previous.bbox.y0;
                let next_line = (previous.bbox.x0 - line.bbox.x0).abs() < 2.0
                    && line.bbox.y0 > previous.bbox.y0
                    && line.bbox.y0 < previous.bbox.y1 + height;
                if next_line
                    && rules.kind_of(&previous.text).is_none()
                    && rules.kind_of(&joined).is_some()
                {
                    previous.text = joined;
                    previous.bbox.x1 = previous.bbox.x1.max(line.bbox.x1);
                    continue;
                }
            }
            lines.push(line.clone());
        }
        if !lines.is_empty() {
            out.push(TextBlock {
                lines,
                ..block.clone()
            });
        }
    }
    out
}

/// Whether the CV is laid out like a table, with the section headings in a
/// column of their own and each section's text to the right of its heading.
/// A sidebar with text under its headings is not that.
fn has_side_headings(pages: &[(u32, Vec<TextBlock>)], rules: &Ruleset) -> bool {
    let mut beside = 0;
    for (_, blocks) in pages {
        let lines: Vec<&TextLine> = blocks.iter().flat_map(|b| &b.lines).collect();
        let (headings, others): (Vec<&TextLine>, Vec<&TextLine>) = lines
            .into_iter()
            .partition(|line| rules.kind_of(&line.text).is_some());
        let Some(top) = headings.iter().map(|h| h.bbox.y0).reduce(f64::min) else {
            continue;
        };
        for heading in &headings {
            let middle = (heading.bbox.y0 + heading.bbox.y1) / 2.0;
            let in_row = |line: &TextLine| line.bbox.y0 < middle && middle < line.bbox.y1;
            let text_beside = others
                .iter()
                .any(|line| line.bbox.x0 > heading.bbox.x1 && in_row(line));
            let text_below = others
                .iter()
                .any(|line| line.bbox.y0 > top && line.bbox.x0 < heading.bbox.x1);
            if text_below {
                return false;
            }
            beside += usize::from(text_beside);
        }
    }
    beside >= 2
}

/// The lines of a page with [side headings](has_side_headings), from top to
/// bottom, each heading before the text to its right. Lines above the first
/// heading keep their order.
fn by_row(blocks: &[TextBlock], rules: &Ruleset) -> Vec<TextBlock> {
    let mut rows: Vec<(f64, usize, &TextLine)> = Vec::new();
    for (index, block) in blocks.iter().enumerate() {
        for line in &block.lines {
            let height = line.bbox.y1 - line.bbox.y0;
            let is_heading = rules.kind_of(&line.text).is_some();
            let y = line.bbox.y0 - if is_heading { height / 2.0 } else { 0.0 };
            rows.push((y, index, line));
        }
    }
    rows.sort_by(|a, b| a.0.total_cmp(&b.0));

    let mut out: Vec<TextBlock> = Vec::new();
    let mut open = None;
    for (_, index, line) in rows {
        match out.last_mut() {
            Some(block) if open == Some(index) => block.lines.push(line.clone()),
            _ => out.push(TextBlock {
                lines: vec![line.clone()],
                ..blocks[index].clone()
            }),
        }
        open = Some(index);
    }
    out
}

fn block_lines(blocks: &[SectionBlock]) -> impl Iterator<Item = &SourceLine> {
    blocks.iter().flat_map(|b| &b.lines)
}

/// A section's heading and content lines.
fn section_lines(section: &Section) -> impl Iterator<Item = &SourceLine> {
    std::iter::once(&section.heading).chain(block_lines(&section.blocks))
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
    use crate::pdf::PdfPage;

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

    /// Lines at `(x, row)`, each column a block, as pdftotext reads a table.
    fn table(columns: &[&[(f64, u32, &str)]]) -> ParsedPdf {
        let mut parsed = pdf(&[]);
        parsed.pages[0].blocks = columns
            .iter()
            .map(|lines| TextBlock {
                flow: 0,
                bbox: BoundingBox::default(),
                lines: lines
                    .iter()
                    .map(|&(x0, row, text)| TextLine {
                        text: text.to_string(),
                        bbox: BoundingBox {
                            x0,
                            y0: 14.0 * f64::from(row),
                            x1: x0 + 100.0,
                            y1: 14.0 * f64::from(row) + 12.0,
                        },
                    })
                    .collect(),
            })
            .collect();
        parsed
    }

    #[test]
    fn reads_headings_beside_their_text_row_by_row() {
        let name: &[(f64, u32, &str)] = &[(200.0, 0, "Jane Example")];
        let cv = split_sections(
            &table(&[
                name,
                &[
                    (40.0, 2, "KOULUTUS"),
                    // Wrapped by the narrow column.
                    (40.0, 4, "TEKNINEN"),
                    (40.0, 5, "OSAAMINEN"),
                    (40.0, 6, "KOKEMUS"),
                ],
                &[
                    (300.0, 2, "Insinööri"),
                    (300.0, 3, "TAMK"),
                    (300.0, 4, "Rust"),
                    (300.0, 6, "Kehittäjä"),
                    (300.0, 7, "Acme"),
                ],
            ]),
            Language::En,
        )
        .expect("splits");

        assert_eq!(texts(&cv.header), [["Jane Example"]]);
        let read: Vec<(&str, Vec<Vec<&str>>)> = cv
            .sections
            .iter()
            .map(|s| (s.heading.text.as_str(), texts(&s.blocks)))
            .collect();
        assert_eq!(
            read,
            [
                ("KOULUTUS", vec![vec!["Insinööri", "TAMK"]]),
                ("TEKNINEN OSAAMINEN", vec![vec!["Rust"]]),
                ("KOKEMUS", vec![vec!["Kehittäjä", "Acme"]]),
            ]
        );

        // A sidebar with its own text is read column by column, as before.
        let sidebar = split_sections(
            &table(&[
                name,
                &[
                    (40.0, 2, "SKILLS"),
                    (40.0, 3, "Rust"),
                    (40.0, 4, "LANGUAGES"),
                ],
                &[(300.0, 2, "Developer"), (300.0, 4, "Acme")],
            ]),
            Language::En,
        )
        .expect("splits");
        assert_eq!(texts(&sidebar.sections[0].blocks), [["Rust"]]);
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

    fn split(blocks: &[&[&str]]) -> CvSections {
        split_sections(&pdf(blocks), Language::En).expect("splits")
    }

    fn rule_ids(cv: &CvSections) -> Vec<&str> {
        cv.suggestions.iter().map(|s| s.rule_id.as_str()).collect()
    }

    /// A complete CV that needs no changes.
    const COMPLETE: &[&[&str]] = &[
        &[
            "Jane Example",
            "jane@example.com | +358 40 123 4567",
            "Helsinki, Finland | linkedin.com/in/jane-example",
        ],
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
        &["Languages"],
        &["Finnish – native, English – fluent"],
    ];

    #[test]
    fn splits_an_english_cv_into_sections() {
        let cv = split(COMPLETE);

        assert_eq!(texts(&cv.header)[0][0], "Jane Example");
        assert_eq!(
            kinds(&cv),
            [
                SectionKind::Summary,
                SectionKind::Experience,
                SectionKind::Education,
                SectionKind::Skills,
                SectionKind::Languages,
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
        assert!(
            cv.checklist
                .contact_fields
                .iter()
                .filter(|c| c.field != ContactField::Website)
                .all(|c| c.present && c.page == Some(1))
        );
    }

    #[test]
    fn recognizes_finnish_headings() {
        let cv = split(&[
            &["Matti Meikäläinen"],
            &["YHTEYSTIEDOT"],
            &["matti@example.com", "040 123 4567", "Tampere"],
            &["linkedin.com/in/matti"],
            &["KUVAUS"],
            &["Ohjelmistokehittäjä."],
            &["TYÖKOKEMUS"],
            &["Kehittäjä | Esimerkki Oy | 2020-2023"],
            &["KOULUTUS"],
            &["Insinööri (AMK)"],
            &["OSAAMINEN"],
            &["Rust"],
            &["KIELITAITO"],
            &["suomi, englanti"],
            &["SUOSITTELIJAT"],
            &["Maija Esimerkki, maija@example.com"],
        ]);

        assert_eq!(
            kinds(&cv),
            [
                SectionKind::Contact,
                SectionKind::Summary,
                SectionKind::Experience,
                SectionKind::Education,
                SectionKind::Skills,
                SectionKind::Languages,
                SectionKind::References,
            ]
        );
        assert!(cv.suggestions.is_empty(), "{:?}", cv.suggestions);
    }

    #[test]
    fn heading_inside_a_block_splits_it() {
        let cv = split(&[&["Jane Example", "Skills", "Rust", "Education", "MSc"]]);

        assert_eq!(texts(&cv.header), [vec!["Jane Example"]]);
        assert_eq!(kinds(&cv), [SectionKind::Skills, SectionKind::Education]);
        assert_eq!(texts(&cv.sections[0].blocks), [vec!["Rust"]]);
        assert_eq!(texts(&cv.sections[1].blocks), [vec!["MSc"]]);
    }

    #[test]
    fn missing_items_come_most_severe_first_with_feedback() {
        let cv = split(&[
            &["Jane Example", "jane@example.com"],
            &["Experience"],
            &["Senior Engineer | Acme Oy"],
        ]);

        assert_eq!(
            rule_ids(&cv),
            [
                "missing_section.education",
                "missing_section.skills",
                "missing_contact.phone",
                "missing_section.summary",
                "missing_section.languages",
                "missing_contact.location",
                "missing_contact.linkedin",
            ]
        );
        let skills = &cv.suggestions[1];
        assert_eq!(skills.severity, Severity::Critical);
        assert_eq!(
            skills.action,
            SuggestionAction::AddSection {
                kind: SectionKind::Skills,
                importance: Importance::Required
            }
        );
        assert_eq!(skills.title, "Add a skills section");
        assert!(!skills.why.is_empty() && !skills.fix.is_empty());
        assert_eq!(cv.suggestions[3].severity, Severity::Warning);
    }

    #[test]
    fn feedback_follows_the_language() {
        let cv = split_sections(
            &pdf(&[&["Jane Example"], &["Experience"], &["Engineer"]]),
            Language::Fi,
        )
        .expect("splits");

        assert_eq!(cv.language, Language::Fi);
        assert_eq!(cv.suggestions[0].rule_id, "missing_section.education");
        assert_eq!(cv.suggestions[0].title, "Lisää koulutus-osio");
    }

    #[test]
    fn checklist_lists_every_item_with_a_present_flag() {
        let cv = split(&[
            &["Jane Example", "github.com/jane"],
            &["Projects"],
            &["Kleos, a CV checker"],
            &["Skills"],
            &["Rust"],
        ]);

        let section = |kind| {
            cv.checklist
                .sections
                .iter()
                .find(|c| c.kind == kind)
                .expect("listed")
        };
        assert_eq!(cv.checklist.sections.len(), 12);
        assert!(section(SectionKind::Projects).present);
        assert_eq!(
            section(SectionKind::Projects).importance,
            Importance::Optional
        );
        assert!(!section(SectionKind::Awards).present);
        assert!(!section(SectionKind::Experience).present);
        let fields: Vec<(ContactField, bool)> = cv
            .checklist
            .contact_fields
            .iter()
            .map(|c| (c.field, c.present))
            .collect();
        assert_eq!(
            fields,
            [
                (ContactField::Email, false),
                (ContactField::Phone, false),
                (ContactField::Location, false),
                (ContactField::Linkedin, false),
                (ContactField::Website, true),
            ]
        );
        // Optional items are in the checklist but never findings.
        assert!(!rule_ids(&cv).iter().any(|id| id.contains("awards")
            || id.contains("website")
            || id.contains("references")));
    }

    #[test]
    fn contact_details_of_referees_do_not_count() {
        let cv = split(&[
            &["Jane Example"],
            &["Skills"],
            &["Rust"],
            &["References"],
            &["John Referee, +358 40 765 4321, john@example.com, Espoo"],
        ]);

        let missing: Vec<&str> = rule_ids(&cv)
            .into_iter()
            .filter(|id| id.starts_with("missing_contact"))
            .collect();
        assert_eq!(
            missing,
            [
                "missing_contact.email",
                "missing_contact.phone",
                "missing_contact.location",
                "missing_contact.linkedin",
            ]
        );
    }

    #[test]
    fn location_counts_only_in_contact_details_and_not_the_name() {
        let in_experience = split(&[
            &["Jane Example"],
            &["Experience"],
            &["Engineer | Acme Oy, Helsinki"],
        ]);
        let surname = split(&[&["Jane Lahti", "jane@example.com"], &["Skills"], &["Rust"]]);
        let in_contact = split(&[&["Jane Example"], &["Contact"], &["Kotka, Finland"]]);

        let has_location = |cv: &CvSections| {
            cv.checklist
                .contact_fields
                .iter()
                .any(|c| c.field == ContactField::Location && c.present)
        };
        assert!(!has_location(&in_experience));
        assert!(!has_location(&surname));
        assert!(has_location(&in_contact));
    }

    #[test]
    fn flags_content_a_cv_should_leave_out() {
        let mut blocks: Vec<&[&str]> = COMPLETE.to_vec();
        blocks.push(&["Henkilötunnus 131052-308T", "Date of birth: 1 Jan 1990"]);
        blocks.push(&["Marital status: married"]);
        blocks.push(&["References"]);
        blocks.push(&["Available upon request"]);
        let cv = split(&blocks);

        assert_eq!(
            rule_ids(&cv),
            [
                "unwanted.personal_id",
                "unwanted.date_of_birth",
                "unwanted.marital_status",
                "unwanted.references_on_request",
            ]
        );
        assert_eq!(
            cv.suggestions[0].action,
            SuggestionAction::RemoveContent {
                page: 1,
                text: "Henkilötunnus 131052-308T".into()
            }
        );
        assert_eq!(cv.suggestions[0].severity, Severity::Critical);
        assert_eq!(
            cv.suggestions[3].action,
            SuggestionAction::RemoveContent {
                page: 1,
                text: "Available upon request".into()
            }
        );
    }

    #[test]
    fn unknown_all_caps_heading_becomes_other_section() {
        let cv = split(&[
            &["JANE EXAMPLE"],
            &["Experience"],
            &["Senior Engineer | Acme Oy"],
            &["^MY JOURNEY"],
            &["Started coding at twelve."],
        ]);

        // The all-caps name before the first heading stays in the header.
        assert_eq!(texts(&cv.header), [vec!["JANE EXAMPLE"]]);
        assert_eq!(kinds(&cv), [SectionKind::Experience, SectionKind::Other]);
        assert!(!cv.sections[1].standard_heading);
        let rename = cv
            .suggestions
            .iter()
            .find(|s| s.rule_id == "non_standard_heading")
            .expect("rename suggested");
        assert_eq!(
            rename.action,
            SuggestionAction::RenameHeading {
                heading: "MY JOURNEY".into(),
                page: 1
            }
        );
        assert_eq!(
            rename.title,
            "Use a standard heading instead of \"MY JOURNEY\""
        );
        assert_eq!(rename.severity, Severity::Warning);
    }

    #[test]
    fn content_lines_are_not_mistaken_for_headings() {
        let cv = split(&[
            &["Jane Example"],
            &["^Skills"],
            &["SQL"],
            &["AWS, GCP"],
            &["HELSINKI | FINLAND"],
            &["IBM 2020"],
            &["Built the CI pipeline for twelve services"],
        ]);

        assert_eq!(kinds(&cv), [SectionKind::Skills]);
        assert_eq!(cv.sections[0].blocks.len(), 5);
        // "SQL" is ALL CAPS and alone in its block, but in the usual font
        // size, so it stays content.
        assert!(!rule_ids(&cv).contains(&"non_standard_heading"));
    }

    #[test]
    fn keeps_page_and_position_of_every_line() {
        let cv = split(&[&["Jane"], &["Skills"], &["Rust"]]);

        let rust = &cv.sections[0].blocks[0].lines[0];
        assert_eq!(rust.page, 1);
        assert_eq!(rust.text, "Rust");
        assert!(rust.bbox.y1 > cv.sections[0].heading.bbox.y1);
    }

    #[test]
    fn serializes_suggestions_flat_for_the_frontend() {
        let cv = split(&[&["Jane"], &["Experience"], &["Engineer"]]);

        let json = serde_json::to_value(&cv.suggestions[0]).expect("serializes");

        assert_eq!(json["type"], "add_section");
        assert_eq!(json["kind"], "education");
        assert_eq!(json["importance"], "required");
        assert_eq!(json["ruleId"], "missing_section.education");
        assert_eq!(json["severity"], "critical");
        assert_eq!(json["title"], "Add an education section");
        let back: Suggestion = serde_json::from_value(json).expect("deserializes");
        assert_eq!(back, cv.suggestions[0]);
        let check = serde_json::to_value(&cv.checklist.contact_fields[0]).expect("serializes");
        assert_eq!(
            check,
            serde_json::json!({ "field": "email", "importance": "required", "present": false, "page": null })
        );
    }
}
