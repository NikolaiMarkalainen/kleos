//! The CV structure ruleset (`data/cv_structure.json`).
//!
//! Which headings mean which section, how important each section and
//! contact detail is, what a CV should leave out, and the feedback text for
//! each finding are data, not code, so they can grow and be versioned
//! without touching the logic. The file is built into the library and
//! checked when first used: every feedback must exist in every
//! [`Language`].

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use serde::Deserialize;

use super::{ContactField, Importance, Language, SectionError, SectionKind, Severity};
use crate::util::text::normalize_heading;

const RULESET_JSON: &str = include_str!("../../data/cv_structure.json");

/// Feedback for one finding: a short title, why it matters, how to fix it.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct FeedbackText {
    pub title: String,
    pub why: String,
    pub fix: String,
}

/// Feedback in every supported language.
#[derive(Debug, Clone, Deserialize)]
#[serde(transparent)]
pub(super) struct Feedback(HashMap<Language, FeedbackText>);

impl Feedback {
    /// The feedback in `language`; every language is present once the
    /// ruleset has loaded.
    pub fn text(&self, language: Language) -> Option<&FeedbackText> {
        self.0.get(&language)
    }

    fn check(&self, what: &str) -> Result<(), String> {
        for language in Language::ALL {
            let Some(text) = self.0.get(&language) else {
                return Err(format!("feedback for {what} has no {language:?} text"));
            };
            if [&text.title, &text.why, &text.fix]
                .iter()
                .any(|t| t.trim().is_empty())
            {
                return Err(format!("feedback for {what} has empty {language:?} text"));
            }
        }
        Ok(())
    }
}

/// A section kind the ruleset defines.
#[derive(Debug)]
pub(super) struct SectionRule {
    pub kind: SectionKind,
    pub importance: Importance,
    /// Present for required and recommended sections.
    pub feedback: Option<Feedback>,
}

/// A contact detail the ruleset looks for.
#[derive(Debug)]
pub(super) struct ContactFieldRule {
    pub field: ContactField,
    pub importance: Importance,
    /// Present for required and recommended fields.
    pub feedback: Option<Feedback>,
}

/// How unwanted content is recognized.
#[derive(Debug)]
pub(super) enum Detector {
    /// Any of these phrases, as whole words.
    Phrases(Vec<String>),
    /// A Finnish personal identity code.
    FinnishPersonalId,
}

/// Something a CV should not contain.
#[derive(Debug)]
pub(super) struct UnwantedRule {
    pub id: String,
    pub severity: Severity,
    pub detector: Detector,
    pub feedback: Feedback,
}

/// A check on the contents extracted from a CV.
#[derive(Debug)]
pub(super) struct ContentCheckRule {
    pub id: String,
    pub severity: Severity,
    /// Whole-word phrases the check looks for, if it is phrase-based.
    pub phrases: Vec<String>,
    pub feedback: Feedback,
}

/// The parsed ruleset.
#[derive(Debug)]
pub(super) struct Ruleset {
    pub version: u32,
    by_heading: HashMap<String, SectionKind>,
    /// Every section kind the ruleset defines, in file order.
    pub sections: Vec<SectionRule>,
    /// Contact details to look for, in file order.
    pub contact_fields: Vec<ContactFieldRule>,
    /// Cities and countries, lowercase, that count as a location.
    pub places: Vec<String>,
    /// Feedback for a heading ATS software may not recognize.
    pub non_standard_heading: Feedback,
    pub unwanted: Vec<UnwantedRule>,
    pub content_checks: Vec<ContentCheckRule>,
}

impl Ruleset {
    /// The section a heading names, if it is a known heading.
    pub fn kind_of(&self, heading: &str) -> Option<SectionKind> {
        self.by_heading.get(&normalize_heading(heading)).copied()
    }

    /// The content check with this id.
    pub fn content_check(&self, id: &str) -> Option<&ContentCheckRule> {
        self.content_checks.iter().find(|c| c.id == id)
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RulesetFile {
    version: u32,
    /// For people reading the file; not used.
    #[serde(rename = "description")]
    _description: String,
    sections: Vec<SectionEntry>,
    contact_fields: Vec<ContactFieldEntry>,
    places: Places,
    heading_feedback: HeadingFeedback,
    unwanted_content: Vec<UnwantedEntry>,
    content_checks: Vec<ContentCheckEntry>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ContentCheckEntry {
    id: String,
    severity: Severity,
    #[serde(default)]
    phrases: Vec<String>,
    feedback: Feedback,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SectionEntry {
    kind: SectionKind,
    importance: Importance,
    /// Headings per language code (`en`, `fi`, ...).
    headings: HashMap<String, Vec<String>>,
    feedback: Option<Feedback>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ContactFieldEntry {
    field: ContactField,
    importance: Importance,
    feedback: Option<Feedback>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Places {
    countries: Vec<String>,
    cities: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct HeadingFeedback {
    non_standard: Feedback,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct UnwantedEntry {
    id: String,
    severity: Severity,
    phrases: Option<Vec<String>>,
    pattern: Option<Pattern>,
    feedback: Feedback,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Pattern {
    FinnishPersonalId,
}

/// The built-in ruleset, loaded once.
pub(super) fn rules() -> Result<&'static Ruleset, SectionError> {
    static RULES: OnceLock<Result<Ruleset, String>> = OnceLock::new();
    RULES
        .get_or_init(|| parse_rules(RULESET_JSON))
        .as_ref()
        .map_err(|reason| SectionError::InvalidRuleset(reason.clone()))
}

/// Checks that an item has feedback exactly when it can become a finding.
fn check_feedback(
    importance: Importance,
    feedback: Option<&Feedback>,
    what: &str,
) -> Result<(), String> {
    match (importance, feedback) {
        (Importance::Optional, _) => feedback.map_or(Ok(()), |f| f.check(what)),
        (_, Some(feedback)) => feedback.check(what),
        (_, None) => Err(format!("{what} is {importance:?} but has no feedback")),
    }
}

fn parse_rules(json: &str) -> Result<Ruleset, String> {
    let file: RulesetFile = serde_json::from_str(json).map_err(|e| e.to_string())?;

    let mut by_heading = HashMap::new();
    let mut sections: Vec<SectionRule> = Vec::new();
    for entry in file.sections {
        let kind = entry.kind;
        if kind == SectionKind::Other {
            return Err("`other` is not a section kind the ruleset may define".into());
        }
        if sections.iter().any(|s| s.kind == kind) {
            return Err(format!("section {kind:?} is listed twice"));
        }
        check_feedback(
            entry.importance,
            entry.feedback.as_ref(),
            &format!("section {kind:?}"),
        )?;
        for heading in entry.headings.values().flatten() {
            let key = normalize_heading(heading);
            if key.is_empty() {
                return Err(format!("empty heading for {kind:?}"));
            }
            if let Some(previous) = by_heading.insert(key, kind)
                && previous != kind
            {
                return Err(format!(
                    "heading `{heading}` is listed for both {previous:?} and {kind:?}"
                ));
            }
        }
        sections.push(SectionRule {
            kind,
            importance: entry.importance,
            feedback: entry.feedback,
        });
    }

    let mut seen = HashSet::new();
    let mut contact_fields = Vec::new();
    for entry in file.contact_fields {
        let field = entry.field;
        if !seen.insert(field) {
            return Err(format!("contact field {field:?} is listed twice"));
        }
        check_feedback(
            entry.importance,
            entry.feedback.as_ref(),
            &format!("contact field {field:?}"),
        )?;
        contact_fields.push(ContactFieldRule {
            field,
            importance: entry.importance,
            feedback: entry.feedback,
        });
    }

    let places: Vec<String> = file
        .places
        .countries
        .iter()
        .chain(&file.places.cities)
        .map(|p| p.trim().to_lowercase())
        .collect();
    if places.iter().any(String::is_empty) {
        return Err("empty place name".into());
    }

    let non_standard_heading = file.heading_feedback.non_standard;
    non_standard_heading.check("non-standard headings")?;

    let mut ids = HashSet::new();
    let mut unwanted = Vec::new();
    for entry in file.unwanted_content {
        if !ids.insert(entry.id.clone()) {
            return Err(format!("unwanted content `{}` is listed twice", entry.id));
        }
        let detector = match (entry.phrases, entry.pattern) {
            (Some(phrases), None) if !phrases.iter().any(|p| p.trim().is_empty()) => {
                Detector::Phrases(phrases)
            }
            (None, Some(Pattern::FinnishPersonalId)) => Detector::FinnishPersonalId,
            _ => {
                return Err(format!(
                    "unwanted content `{}` needs either non-empty `phrases` or a `pattern`",
                    entry.id
                ));
            }
        };
        entry
            .feedback
            .check(&format!("unwanted content `{}`", entry.id))?;
        unwanted.push(UnwantedRule {
            id: entry.id,
            severity: entry.severity,
            detector,
            feedback: entry.feedback,
        });
    }

    let mut content_checks = Vec::new();
    for entry in file.content_checks {
        if !ids.insert(entry.id.clone()) {
            return Err(format!("check `{}` is listed twice", entry.id));
        }
        if entry.phrases.iter().any(|p| p.trim().is_empty()) {
            return Err(format!("content check `{}` has an empty phrase", entry.id));
        }
        entry
            .feedback
            .check(&format!("content check `{}`", entry.id))?;
        content_checks.push(ContentCheckRule {
            id: entry.id,
            severity: entry.severity,
            phrases: entry.phrases,
            feedback: entry.feedback,
        });
    }

    Ok(Ruleset {
        version: file.version,
        by_heading,
        sections,
        contact_fields,
        places,
        non_standard_heading,
        unwanted,
        content_checks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A minimal valid ruleset, with `sections`, `contact` and `unwanted`
    /// spliced in.
    fn ruleset(sections: &str, contact: &str, unwanted: &str) -> String {
        let feedback = r#"{ "en": { "title": "t", "why": "w", "fix": "f" },
                            "fi": { "title": "t", "why": "w", "fix": "f" } }"#;
        format!(
            r#"{{ "version": 1, "description": "",
                "sections": [{sections}], "contactFields": [{contact}],
                "places": {{ "countries": ["finland"], "cities": [] }},
                "headingFeedback": {{ "nonStandard": {feedback} }},
                "unwantedContent": [{unwanted}], "contentChecks": [] }}"#
        )
    }

    fn importance_of(rules: &Ruleset, kind: SectionKind) -> Option<Importance> {
        rules
            .sections
            .iter()
            .find(|s| s.kind == kind)
            .map(|s| s.importance)
    }

    #[test]
    fn built_in_ruleset_is_valid() {
        let rules = rules().expect("ruleset loads");

        assert!(rules.version >= 4);
        for id in super::super::content::CHECK_IDS {
            assert!(rules.content_check(id).is_some(), "missing check {id}");
        }
        assert_eq!(
            rules.kind_of("WORK EXPERIENCE"),
            Some(SectionKind::Experience)
        );
        assert_eq!(rules.kind_of("Työkokemus:"), Some(SectionKind::Experience));
        assert_eq!(rules.kind_of("KOULUTUS"), Some(SectionKind::Education));
        assert_eq!(rules.kind_of("Osaaminen"), Some(SectionKind::Skills));
        assert_eq!(rules.kind_of("OSAAMISET"), Some(SectionKind::Skills));
        assert_eq!(rules.kind_of("COMPETENCES"), Some(SectionKind::Skills));
        assert_eq!(rules.kind_of("YHTEYSTIEDOT"), Some(SectionKind::Contact));
        assert_eq!(
            rules.kind_of("Suosittelijat"),
            Some(SectionKind::References)
        );
        assert_eq!(rules.kind_of("Senior Engineer"), None);
        assert_eq!(rules.sections.len(), 12);
        assert_eq!(
            importance_of(rules, SectionKind::Skills),
            Some(Importance::Required)
        );
        assert_eq!(
            importance_of(rules, SectionKind::References),
            Some(Importance::Optional)
        );
        assert!(rules.places.iter().any(|p| p == "helsinki"));
        assert!(rules.unwanted.iter().any(|u| u.id == "personal_id"));
        let summary = rules
            .sections
            .iter()
            .find(|s| s.kind == SectionKind::Summary)
            .and_then(|s| s.feedback.as_ref())
            .and_then(|f| f.text(Language::Fi))
            .expect("Finnish summary feedback");
        assert!(!summary.title.is_empty());
    }

    #[test]
    fn minimal_ruleset_parses() {
        assert!(parse_rules(&ruleset("", "", "")).is_ok());
    }

    #[test]
    fn rejects_a_heading_listed_for_two_sections() {
        let json = ruleset(
            r#"{ "kind": "skills", "importance": "optional", "headings": { "en": ["skills"] } },
               { "kind": "projects", "importance": "optional", "headings": { "en": ["Skills"] } }"#,
            "",
            "",
        );

        assert!(parse_rules(&json).is_err());
    }

    #[test]
    fn rejects_unknown_kinds_fields_and_importance() {
        let unknown_kind = ruleset(
            r#"{ "kind": "astrology", "importance": "optional", "headings": { "en": ["stars"] } }"#,
            "",
            "",
        );
        let unknown_field = ruleset("", r#"{ "field": "fax", "importance": "optional" }"#, "");
        let unknown_importance = ruleset(
            r#"{ "kind": "skills", "importance": "vital", "headings": { "en": ["skills"] } }"#,
            "",
            "",
        );

        assert!(parse_rules(&unknown_kind).is_err());
        assert!(parse_rules(&unknown_field).is_err());
        assert!(parse_rules(&unknown_importance).is_err());
    }

    #[test]
    fn rejects_duplicates() {
        let section_twice = ruleset(
            r#"{ "kind": "skills", "importance": "optional", "headings": { "en": ["skills"] } },
               { "kind": "skills", "importance": "optional", "headings": { "en": ["abilities"] } }"#,
            "",
            "",
        );
        let field_twice = ruleset(
            "",
            r#"{ "field": "email", "importance": "optional" },
               { "field": "email", "importance": "optional" }"#,
            "",
        );

        assert!(parse_rules(&section_twice).is_err());
        assert!(parse_rules(&field_twice).is_err());
    }

    #[test]
    fn findings_need_feedback_in_every_language() {
        let no_feedback = ruleset(
            r#"{ "kind": "skills", "importance": "required", "headings": { "en": ["skills"] } }"#,
            "",
            "",
        );
        let english_only = ruleset(
            "",
            r#"{ "field": "email", "importance": "required",
                 "feedback": { "en": { "title": "t", "why": "w", "fix": "f" } } }"#,
            "",
        );
        let empty_fix = ruleset(
            "",
            "",
            r#"{ "id": "dob", "severity": "warning", "phrases": ["born"],
                 "feedback": { "en": { "title": "t", "why": "w", "fix": " " },
                               "fi": { "title": "t", "why": "w", "fix": "f" } } }"#,
        );

        assert!(parse_rules(&no_feedback).is_err());
        assert!(parse_rules(&english_only).is_err());
        assert!(parse_rules(&empty_fix).is_err());
    }

    #[test]
    fn unwanted_content_needs_one_detector() {
        let feedback = r#""feedback": { "en": { "title": "t", "why": "w", "fix": "f" },
                                         "fi": { "title": "t", "why": "w", "fix": "f" } }"#;
        let neither = ruleset(
            "",
            "",
            &format!(r#"{{ "id": "x", "severity": "warning", {feedback} }}"#),
        );
        let both = ruleset(
            "",
            "",
            &format!(
                r#"{{ "id": "x", "severity": "warning", "phrases": ["a"],
                     "pattern": "finnish_personal_id", {feedback} }}"#
            ),
        );
        let unknown_pattern = ruleset(
            "",
            "",
            &format!(r#"{{ "id": "x", "severity": "warning", "pattern": "ssn", {feedback} }}"#),
        );

        assert!(parse_rules(&neither).is_err());
        assert!(parse_rules(&both).is_err());
        assert!(parse_rules(&unknown_pattern).is_err());
    }
}
