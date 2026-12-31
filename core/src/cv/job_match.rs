//! How well a CV matches a job description's ATS keywords.
//!
//! The LLM lists the job's key terms (skills, tools, qualifications, job
//! titles); this module decides, without the LLM, which of them the CV
//! has. A keyword is kept only if the job description contains its `quote`,
//! so none is invented. It counts as found where a CV value has its term, a
//! spelling variant (`aliases`, "Postgres" for "PostgreSQL") or the same thing
//! in other words or another language (`equivalents`, "information security"
//! for "tietoturva"), in any grammatical form. Only spelling variants lead to
//! advice to use the job's own term. Terms of one or two characters ("C",
//! "Go", "R") are only looked for in the skills list, where they can't be
//! ordinary words.
//!
//! The list can be sent back with the next request for the same job, so that
//! scores before and after an edit are measured against the same keywords.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::content::{CvContent, SourceText, labelled_texts, words};

/// Most characters of job description text that are sent to the LLM.
pub const MAX_JOB_CHARS: usize = 15_000;

/// Most keywords kept per job description.
const MAX_KEYWORDS: usize = 40;

/// Most aliases, and most equivalents, looked for per keyword.
const MAX_ALIASES: usize = 4;

/// Most characters in a term, a quote or another spelling.
const MAX_TERM_CHARS: usize = 80;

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

/// A keyword of a job, as the LLM lists it or as sent back by the client.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Keyword {
    /// The skill or requirement in its basic dictionary form, in the job
    /// description's language: `Linux`, `tietoturva`.
    pub term: String,
    /// The words exactly as the job description writes them: `Linuxista`.
    #[serde(default)]
    #[schemars(required)]
    pub quote: String,
    /// Other spellings, short forms or names of exactly the same thing.
    #[serde(default)]
    #[schemars(required)]
    pub aliases: Vec<String>,
    /// How a CV in another language, or in ordinary other words, would say
    /// the same thing.
    #[serde(default)]
    #[schemars(required)]
    pub equivalents: Vec<String>,
    pub kind: KeywordKind,
    pub importance: KeywordImportance,
}

/// One of the job's keywords and where the CV has it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobKeyword {
    #[serde(flatten)]
    pub keyword: Keyword,
    /// Whether the CV has the term, an alias or an equivalent.
    pub found: bool,
    /// The alias the CV uses, when it doesn't use the term itself. ATS
    /// systems often look for the job's own term.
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

/// The keywords that the job description really contains, cleaned up and
/// without duplicates.
pub(super) fn verify_keywords(job_description: &str, keywords: Vec<Keyword>) -> Vec<Keyword> {
    let job = SourceText::new(job_description.lines());
    let clean = |text: &str| text.split_whitespace().collect::<Vec<_>>().join(" ");
    let usable = |text: &str| !words(text).is_empty() && text.chars().count() <= MAX_TERM_CHARS;
    let clean_list = |list: Vec<String>| -> Vec<String> {
        list.iter()
            .map(|text| clean(text))
            .filter(|text| usable(text))
            .take(MAX_ALIASES)
            .collect()
    };
    let mut seen: Vec<String> = Vec::new();
    let mut out = Vec::new();
    for mut keyword in keywords {
        keyword.term = clean(&keyword.term);
        keyword.quote = clean(&keyword.quote);
        if keyword.quote.is_empty() {
            keyword.quote = keyword.term.clone();
        }
        if !usable(&keyword.quote) || !job.contains(&keyword.quote) {
            continue;
        }
        if !usable(&keyword.term) || !is_form_of(&keyword.term, &keyword.quote) {
            keyword.term = keyword.quote.clone();
        }
        let key = words(&keyword.term);
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        keyword.aliases = clean_list(keyword.aliases);
        keyword.equivalents = clean_list(keyword.equivalents);
        out.push(keyword);
        if out.len() == MAX_KEYWORDS {
            break;
        }
    }
    out
}

/// Whether every word of `term` starts like a word of `quote`, so that it is
/// a basic form of it and not something else.
fn is_form_of(term: &str, quote: &str) -> bool {
    let (term, quote) = (words(term), words(quote));
    term.split(' ').all(|word| {
        quote.split(' ').any(|quoted| {
            let shared = word
                .chars()
                .zip(quoted.chars())
                .take_while(|(a, b)| a == b)
                .count();
            word == quoted || shared >= 3
        })
    })
}

/// Checks verified keywords against the CV.
pub(super) fn match_keywords(content: &CvContent, keywords: Vec<Keyword>) -> JobMatch {
    let texts: Vec<(String, SourceText)> = labelled_texts(content)
        .into_iter()
        .map(|(path, text)| (path, SourceText::new([text])))
        .collect();
    let places = |spelling: &str| -> Vec<String> {
        let short = words(spelling).chars().count() <= 2;
        texts
            .iter()
            .filter(|(path, _)| !short || path.starts_with("skills"))
            .filter(|(_, text)| text.contains_form(spelling))
            .map(|(path, _)| path.clone())
            .collect()
    };

    let mut keywords: Vec<JobKeyword> = keywords
        .into_iter()
        .map(|keyword| {
            let mut matched_as = None;
            let mut found_in = places(&keyword.term);
            if found_in.is_empty() {
                found_in = places(&keyword.quote);
            }
            if found_in.is_empty() {
                let alias = keyword
                    .aliases
                    .iter()
                    .map(|alias| (alias, places(alias)))
                    .find(|(_, found)| !found.is_empty());
                if let Some((alias, found)) = alias {
                    matched_as = Some(alias.clone());
                    found_in = found;
                }
            }
            if found_in.is_empty() {
                for equivalent in &keyword.equivalents {
                    for path in places(equivalent) {
                        if !found_in.contains(&path) {
                            found_in.push(path);
                        }
                    }
                }
            }
            JobKeyword {
                keyword,
                found: !found_in.is_empty(),
                matched_as,
                found_in,
            }
        })
        .collect();
    // Stable: keeps the LLM's order within each importance.
    keywords.sort_by_key(|k| k.keyword.importance == KeywordImportance::Preferred);

    let count = |importance, found_only: bool| {
        keywords
            .iter()
            .filter(|k| k.keyword.importance == importance && (k.found || !found_only))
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

    fn reply(term: &str, aliases: &[&str], importance: KeywordImportance) -> Keyword {
        Keyword {
            term: term.into(),
            quote: term.into(),
            equivalents: vec![],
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
        let keywords = verify_keywords(
            JOB,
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
        let result = match_keywords(&content(), keywords);

        let summary: Vec<(&str, bool, Option<&str>, Vec<&str>)> = result
            .keywords
            .iter()
            .map(|k| {
                (
                    k.keyword.term.as_str(),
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
    fn matches_an_english_cv_to_a_finnish_job() {
        use KeywordImportance::Required;
        let job = "Ymmärrystä Linuxista, konteista (kuten Docker) ja tietoturvasta.";
        let keyword = |term: &str, quote: &str, equivalents: &[&str]| Keyword {
            quote: quote.into(),
            equivalents: equivalents.iter().map(|e| e.to_string()).collect(),
            ..reply(term, &[], Required)
        };
        let cv = CvContent {
            skills: vec!["Linux".into(), "Containers".into()],
            ..CvContent::default()
        };

        let keywords = verify_keywords(
            job,
            vec![
                keyword("Linux", "Linuxista", &[]),
                keyword("kontti", "konteista", &["container"]),
                keyword("tietoturva", "tietoturvasta", &["information security"]),
                // Not a form of the quoted word: shown as the job writes it.
                keyword("Kubernetes", "Docker", &[]),
            ],
        );
        let result = match_keywords(&cv, keywords);

        let summary: Vec<(&str, bool, Option<&str>)> = result
            .keywords
            .iter()
            .map(|k| (k.keyword.term.as_str(), k.found, k.matched_as.as_deref()))
            .collect();
        assert_eq!(
            summary,
            [
                ("Linux", true, None),
                ("kontti", true, None),
                ("tietoturva", false, None),
                ("Docker", false, None),
            ]
        );
    }

    #[test]
    fn no_keywords_scores_zero() {
        let result = match_keywords(&content(), vec![]);

        assert_eq!(result.score, 0);
        assert!(result.keywords.is_empty());
    }
}
