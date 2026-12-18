//! How well a CV matches a job description's ATS keywords.
//!
//! The LLM lists the job's key terms (skills, tools, qualifications, job
//! titles); this module decides, without the LLM, which of them the CV
//! has. A term is kept only if the job description itself contains it, so
//! no keyword is invented. A term counts as found where a CV value has its
//! words, or the words of one of its other spellings (`aliases`, such as
//! "Postgres" for "PostgreSQL"), next to each other. Terms of one or two
//! characters ("C", "Go", "R") are only looked for in the skills list,
//! where they can't be ordinary words.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::content::{CvContent, SourceText, labelled_texts, words};

/// Most characters of job description text that are sent to the LLM.
pub const MAX_JOB_CHARS: usize = 15_000;

/// Most keywords kept per job description.
const MAX_KEYWORDS: usize = 40;

/// Most other spellings looked for per keyword.
const MAX_ALIASES: usize = 3;

/// What kind of requirement a keyword is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum KeywordKind {
    /// A technical or professional skill, tool, method or technology.
    HardSkill,
    /// A personal or interpersonal skill.
    SoftSkill,
    /// A degree, certificate, licence or amount of experience.
    Qualification,
    /// A job title or role name.
    JobTitle,
    /// A spoken language.
    Language,
    Other,
}

/// How much the job needs a keyword.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum KeywordImportance {
    /// Listed as a requirement or must-have.
    Required,
    /// Listed as nice to have, or mentioned without being required.
    Preferred,
}

/// A keyword as the LLM lists it.
#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub(super) struct ReplyKeyword {
    /// The term exactly as the job description writes it.
    term: String,
    /// Up to 3 other common spellings or abbreviations of the same thing.
    aliases: Vec<String>,
    kind: KeywordKind,
    importance: KeywordImportance,
}

/// One of the job's keywords and where the CV has it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobKeyword {
    /// The term as the job description writes it.
    pub term: String,
    pub kind: KeywordKind,
    pub importance: KeywordImportance,
    /// Whether the CV has the term or one of its other spellings.
    pub found: bool,
    /// The other spelling the CV uses, when it doesn't use the term itself.
    /// ATS systems often look for the job's exact wording.
    pub matched_as: Option<String>,
    /// Where the CV has it, e.g. `skills[2]`, `experience[0].highlights[1]`.
    pub found_in: Vec<String>,
}

/// How well the CV covers the job's keywords.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobMatch {
    /// 0–100: found keywords, required ones counting double.
    pub score: u8,
    pub required_found: usize,
    pub required_total: usize,
    pub preferred_found: usize,
    pub preferred_total: usize,
    /// Required keywords first, then preferred; in the job's order of
    /// importance within each.
    pub keywords: Vec<JobKeyword>,
}

/// Checks the LLM's keywords against the job description and the CV.
pub(super) fn match_keywords(
    job_description: &str,
    content: &CvContent,
    replies: Vec<ReplyKeyword>,
) -> JobMatch {
    let job = SourceText::new(job_description.lines());
    let texts: Vec<(String, SourceText)> = labelled_texts(content)
        .into_iter()
        .map(|(path, text)| (path, SourceText::new([text])))
        .collect();

    let mut seen: Vec<String> = Vec::new();
    let mut keywords: Vec<JobKeyword> = Vec::new();
    for reply in replies {
        let term = reply.term.split_whitespace().collect::<Vec<_>>().join(" ");
        let key = words(&term);
        if key.is_empty() || term.chars().count() > 80 || !job.contains(&term) {
            continue;
        }
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);

        let spellings = std::iter::once(term.clone()).chain(
            reply
                .aliases
                .iter()
                .map(|a| a.trim().to_string())
                .filter(|a| !words(a).is_empty())
                .take(MAX_ALIASES),
        );
        let mut matched_as = None;
        let mut found_in: Vec<String> = Vec::new();
        for (index, spelling) in spellings.enumerate() {
            let short = words(&spelling).chars().count() <= 2;
            for (path, text) in &texts {
                let searchable = !short || path.starts_with("skills");
                if searchable && text.contains(&spelling) && !found_in.contains(path) {
                    found_in.push(path.clone());
                    if index > 0 && matched_as.is_none() {
                        matched_as = Some(spelling.clone());
                    }
                }
            }
            if index == 0 && !found_in.is_empty() {
                // The job's own term is there: other spellings don't matter.
                break;
            }
        }
        keywords.push(JobKeyword {
            term,
            kind: reply.kind,
            importance: reply.importance,
            found: !found_in.is_empty(),
            matched_as,
            found_in,
        });
        if keywords.len() == MAX_KEYWORDS {
            break;
        }
    }
    // Stable: keeps the LLM's order within each importance.
    keywords.sort_by_key(|k| k.importance == KeywordImportance::Preferred);

    let count = |importance, found_only: bool| {
        keywords
            .iter()
            .filter(|k| k.importance == importance && (k.found || !found_only))
            .count()
    };
    let required_total = count(KeywordImportance::Required, false);
    let required_found = count(KeywordImportance::Required, true);
    let preferred_total = count(KeywordImportance::Preferred, false);
    let preferred_found = count(KeywordImportance::Preferred, true);
    let total = 2 * required_total + preferred_total;
    let found = 2 * required_found + preferred_found;
    let score = (100 * found + total / 2)
        .checked_div(total)
        .map_or(0, |score| u8::try_from(score).unwrap_or(100));
    JobMatch {
        score,
        required_found,
        required_total,
        preferred_found,
        preferred_total,
        keywords,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cv::ExperienceEntry;

    const JOB: &str = "Backend Engineer\n\
        Requirements: 3+ years of Rust, PostgreSQL and Kubernetes.\n\
        Nice to have: Go, stakeholder management.";

    fn reply(term: &str, aliases: &[&str], importance: KeywordImportance) -> ReplyKeyword {
        ReplyKeyword {
            term: term.into(),
            aliases: aliases.iter().map(|a| a.to_string()).collect(),
            kind: KeywordKind::HardSkill,
            importance,
        }
    }

    fn content() -> CvContent {
        CvContent {
            experience: vec![ExperienceEntry {
                title: Some("Software Engineer".into()),
                highlights: vec![
                    "Built the billing service in Rust on Postgres".into(),
                    "Helped the team go live early".into(),
                ],
                ..ExperienceEntry::default()
            }],
            skills: vec!["Rust".into(), "Docker".into()],
            ..CvContent::default()
        }
    }

    #[test]
    fn finds_terms_and_other_spellings_and_drops_invented_ones() {
        use KeywordImportance::{Preferred, Required};
        let result = match_keywords(
            JOB,
            &content(),
            vec![
                reply("Go", &["Golang"], Preferred),
                reply("Rust", &[], Required),
                reply("PostgreSQL", &["Postgres"], Required),
                reply("Kubernetes", &["k8s"], Required),
                // Not in the job description: invented.
                reply("Terraform", &[], Required),
                reply("rust", &[], Required),
            ],
        );

        let summary: Vec<(&str, bool, Option<&str>, Vec<&str>)> = result
            .keywords
            .iter()
            .map(|k| {
                (
                    k.term.as_str(),
                    k.found,
                    k.matched_as.as_deref(),
                    k.found_in.iter().map(String::as_str).collect(),
                )
            })
            .collect();
        assert_eq!(
            summary,
            [
                (
                    "Rust",
                    true,
                    None,
                    vec!["experience[0].highlights[0]", "skills[0]"]
                ),
                (
                    "PostgreSQL",
                    true,
                    Some("Postgres"),
                    vec!["experience[0].highlights[0]"]
                ),
                ("Kubernetes", false, None, vec![]),
                // "go live" in a bullet is not the Go language.
                ("Go", false, None, vec![]),
            ]
        );
        assert_eq!((result.required_found, result.required_total), (2, 3));
        assert_eq!((result.preferred_found, result.preferred_total), (0, 1));
        // (2 * 2 + 0) / (2 * 3 + 1) = 57%.
        assert_eq!(result.score, 57);
    }

    #[test]
    fn no_keywords_scores_zero() {
        let result = match_keywords(JOB, &content(), vec![]);

        assert_eq!(result.score, 0);
        assert!(result.keywords.is_empty());
    }
}
