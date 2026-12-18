//! The section heading ruleset (`data/section_headings.json`).
//!
//! Which headings mean which section is data, not code, so it can grow and
//! be versioned without touching the logic. The file is built into the
//! library and checked when first used.

use std::collections::HashMap;
use std::sync::OnceLock;

use serde::Deserialize;

use super::{SectionError, SectionKind};
use crate::util::text::normalize_heading;

const RULESET_JSON: &str = include_str!("../../data/section_headings.json");

/// Section headings by normalized text, and which sections a CV should have.
#[derive(Debug)]
pub(super) struct HeadingRules {
    pub version: u32,
    by_heading: HashMap<String, SectionKind>,
    /// Recommended sections, in the order the file lists them.
    pub recommended: Vec<SectionKind>,
}

impl HeadingRules {
    /// The section a heading names, if it is a known heading.
    pub fn kind_of(&self, heading: &str) -> Option<SectionKind> {
        self.by_heading.get(&normalize_heading(heading)).copied()
    }
}

#[derive(Debug, Deserialize)]
struct RulesetFile {
    version: u32,
    sections: Vec<SectionRule>,
}

#[derive(Debug, Deserialize)]
struct SectionRule {
    kind: SectionKind,
    recommended: bool,
    /// Headings per language code (`en`, `fi`, ...).
    headings: HashMap<String, Vec<String>>,
}

/// The built-in ruleset, loaded once.
pub(super) fn rules() -> Result<&'static HeadingRules, SectionError> {
    static RULES: OnceLock<Result<HeadingRules, String>> = OnceLock::new();
    RULES
        .get_or_init(|| parse_rules(RULESET_JSON))
        .as_ref()
        .map_err(|reason| SectionError::InvalidRuleset(reason.clone()))
}

fn parse_rules(json: &str) -> Result<HeadingRules, String> {
    let file: RulesetFile = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let mut by_heading = HashMap::new();
    let mut recommended = Vec::new();
    for rule in file.sections {
        if rule.kind == SectionKind::Other {
            return Err("`other` is not a section kind the ruleset may define".into());
        }
        if rule.recommended {
            recommended.push(rule.kind);
        }
        for heading in rule.headings.values().flatten() {
            let key = normalize_heading(heading);
            if key.is_empty() {
                return Err(format!("empty heading for {:?}", rule.kind));
            }
            if let Some(previous) = by_heading.insert(key, rule.kind)
                && previous != rule.kind
            {
                return Err(format!(
                    "heading `{heading}` is listed for both {previous:?} and {:?}",
                    rule.kind
                ));
            }
        }
    }
    Ok(HeadingRules {
        version: file.version,
        by_heading,
        recommended,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn built_in_ruleset_is_valid() {
        let rules = rules().expect("ruleset loads");

        assert!(rules.version >= 1);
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
        assert_eq!(rules.kind_of("Senior Engineer"), None);
        assert_eq!(
            rules.recommended,
            [
                SectionKind::Summary,
                SectionKind::Experience,
                SectionKind::Education,
                SectionKind::Skills
            ]
        );
    }

    #[test]
    fn rejects_a_heading_listed_for_two_sections() {
        let json = r#"{ "version": 1, "sections": [
            { "kind": "skills", "recommended": true, "headings": { "en": ["skills"] } },
            { "kind": "projects", "recommended": false, "headings": { "en": ["Skills"] } }
        ] }"#;

        assert!(parse_rules(json).is_err());
    }

    #[test]
    fn rejects_unknown_kinds() {
        let json = r#"{ "version": 1, "sections": [
            { "kind": "astrology", "recommended": false, "headings": { "en": ["stars"] } }
        ] }"#;

        assert!(parse_rules(json).is_err());
    }
}
