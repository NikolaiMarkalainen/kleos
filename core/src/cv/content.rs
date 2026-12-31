//! The contents of a CV as structured data, and how they are checked.
//!
//! [`CvContent`] is what an LLM fills in from the CV's text (see
//! [`extract_content`](super::extract_content)). The model is told to copy
//! values exactly, but its word is not trusted: [`verify`] keeps a value
//! only if its words appear, in order, in the CV's own text, and removes
//! anything else, reporting it in [`RemovedValue`]s. What remains is
//! therefore never invented.
//!
//! [`check`] then runs the ruleset's content checks (job entries without
//! dates or titles, bullet points in the first person, ...) on what was
//! kept.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::ruleset::{ContentCheckRule, Ruleset};
use super::{Language, SectionError, Severity};
use crate::util::text::{contains_phrase, join_wrapped, same_word};

/// Ids of the content checks the code runs; a test checks each is in the
/// ruleset.
#[cfg(test)]
pub(super) const CHECK_IDS: [&str; 5] = [
    "experience_missing_dates",
    "experience_missing_title",
    "experience_no_highlights",
    "first_person",
    "education_missing_dates",
];

/// Everything in a CV, as written in it. A field is empty (`null` or `[]`)
/// when the CV does not contain it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CvContent {
    /// The person's full name.
    pub name: Option<String>,
    /// The job title or tagline under the name, e.g. "Backend Developer".
    pub headline: Option<String>,
    pub contact: ContactDetails,
    /// The summary or profile paragraph, exactly as written.
    pub summary: Option<String>,
    /// Jobs, internships and other work, in the order the CV lists them.
    pub experience: Vec<ExperienceEntry>,
    /// Degrees, schools and other education, in the order the CV lists them.
    pub education: Vec<EducationEntry>,
    /// Each skill, tool or technology listed, one per item, as written.
    pub skills: Vec<String>,
    /// The skills under their labels, when the CV groups them ("Frontend:
    /// React, Redux"). Otherwise empty.
    #[serde(default)]
    #[schemars(required)]
    pub skill_groups: Vec<SkillGroup>,
    pub languages: Vec<LanguageSkill>,
    pub certifications: Vec<Certification>,
    pub projects: Vec<Project>,
    /// Any other section (awards, volunteering, interests, ...), with its
    /// heading and items as written.
    pub other_sections: Vec<OtherSection>,
}

/// The person's own contact details (not their referees').
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ContactDetails {
    pub email: Option<String>,
    pub phone: Option<String>,
    /// City, region or country, as written.
    pub location: Option<String>,
    /// The LinkedIn address, as written.
    pub linkedin: Option<String>,
    /// Other web addresses: portfolio, GitHub, personal site.
    pub websites: Vec<String>,
}

/// One job or other work entry.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ExperienceEntry {
    /// The job title or role.
    pub title: Option<String>,
    /// The employer or organization.
    pub employer: Option<String>,
    pub location: Option<String>,
    /// When it started, exactly as written (e.g. "Jan 2022", "01/2022").
    pub start: Option<String>,
    /// When it ended, exactly as written (e.g. "Mar 2024", "Present").
    pub end: Option<String>,
    /// The bullet points or description lines, each as written.
    pub highlights: Vec<String>,
}

/// One degree, school or course of study.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct EducationEntry {
    /// The degree, qualification or programme.
    pub qualification: Option<String>,
    /// The school, university or institution.
    pub institution: Option<String>,
    pub location: Option<String>,
    /// When it started, exactly as written.
    pub start: Option<String>,
    /// When it ended or is expected to end, exactly as written.
    pub end: Option<String>,
    /// Further lines: major, thesis, grades, ...
    pub details: Vec<String>,
}

/// Skills listed under a label of their own.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SkillGroup {
    /// The label as written, without the colon, e.g. "Cloud & DevOps".
    pub name: Option<String>,
    /// Each skill in the group, one per item, as written.
    pub skills: Vec<String>,
}

/// A language and how well the person knows it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct LanguageSkill {
    pub language: Option<String>,
    /// The level as written, e.g. "native", "C1", "erinomainen".
    pub level: Option<String>,
}

/// A certificate, licence or course.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Certification {
    pub name: Option<String>,
    pub issuer: Option<String>,
    /// When it was earned, exactly as written.
    pub date: Option<String>,
}

/// A project.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    /// The whole title line as written, with any technologies listed on it
    /// ("Shop | React, Go").
    pub name: Option<String>,
    /// A web address for the project, as written.
    pub link: Option<String>,
    /// The description lines or bullet points, each as written.
    pub highlights: Vec<String>,
}

/// A section that fits none of the other fields.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct OtherSection {
    pub heading: Option<String>,
    pub items: Vec<String>,
}

/// A value the model returned that is not in the CV, so it was removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemovedValue {
    /// Where it was, e.g. `experience[0].highlights[2]`.
    pub path: String,
    pub value: String,
}

/// A finding about the extracted contents, with feedback.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentFinding {
    /// Stable id, e.g. `content.experience_missing_dates`.
    pub rule_id: String,
    pub severity: Severity,
    /// What it is about, e.g. `experience[1]` or
    /// `experience[0].highlights[2]`.
    pub path: String,
    /// A short label for the item, from the CV (e.g. the job title).
    pub subject: Option<String>,
    pub title: String,
    pub why: String,
    pub fix: String,
}

/// The CV's text, normalized for looking up values in it.
pub(super) struct SourceText {
    /// Lowercase words separated by single spaces, with a space at each end.
    /// [`LINE_HYPHEN`] stands where a hyphen ended a line.
    words: String,
    /// The words of each line known to start an item of its own: it has a
    /// bullet symbol, or was added with [`Self::with_item_starts`].
    item_starts: Vec<String>,
}

/// Marks a hyphen at a line end. It may split one word ("develop-" + "ment")
/// or belong there ("mobiili-" + "sovelluksen"); both readings count.
const LINE_HYPHEN: char = '\u{AD}';

/// Symbols that start a bullet point.
const BULLETS: &[char] = &[
    '•', '●', '▪', '■', '◦', '‣', '∙', '·', '-', '–', '—', '*', '>', '➢', '✓',
];

impl SourceText {
    /// Builds the lookup text from the CV's lines, in reading order. A line
    /// ending in a hyphen is joined to the next with a [`LINE_HYPHEN`].
    pub fn new<'a>(lines: impl IntoIterator<Item = &'a str>) -> Self {
        let mut joined = String::new();
        let mut item_starts = Vec::new();
        for line in lines {
            let line = line.trim();
            if line.starts_with(BULLETS) {
                item_starts.push(words(line));
            }
            match joined.strip_suffix('-') {
                Some(stem) if line.starts_with(char::is_lowercase) => {
                    joined.truncate(stem.len());
                    joined.push(LINE_HYPHEN);
                }
                _ => joined.push(' '),
            }
            joined.push_str(line);
        }
        Self {
            words: format!(" {} ", source_words(&joined)),
            item_starts,
        }
    }

    /// Also treats `lines` as starting items of their own, for bullet
    /// points whose symbol is drawn rather than written.
    pub fn with_item_starts<'a>(mut self, lines: impl IntoIterator<Item = &'a str>) -> Self {
        self.item_starts.extend(lines.into_iter().map(words));
        self
    }

    /// Whether `value` starts a line known to start an item, so it is a
    /// bullet point of its own rather than the rest of the one before it.
    fn starts_item(&self, value: &str) -> bool {
        let value = words(value);
        !value.is_empty()
            && self
                .item_starts
                .iter()
                .any(|line| line.starts_with(&value) || value.starts_with(line.as_str()))
    }

    /// Whether every word of `value` appears in the CV, in the same order
    /// and next to each other. Case, punctuation, bullets and line breaks
    /// are ignored; a value without any letters or digits never matches.
    pub fn contains(&self, value: &str) -> bool {
        let value = words(value);
        !value.is_empty()
            && self
                .words
                .match_indices(' ')
                .any(|(at, _)| starts_with_words(&self.words[at + 1..], &value))
    }

    /// Like [`Self::contains`], but each word may be in another form
    /// ("Linuxista" for "Linux", "APIs" for "API").
    pub fn contains_form(&self, value: &str) -> bool {
        let value = words(value);
        let value: Vec<&str> = value.split_whitespace().collect();
        !value.is_empty()
            && ["", " "].iter().any(|hyphen| {
                let own = self.words.replace(LINE_HYPHEN, hyphen);
                let own: Vec<&str> = own.split_whitespace().collect();
                own.windows(value.len())
                    .any(|window| window.iter().zip(&value).all(|(a, b)| same_word(a, b)))
            })
    }
}

/// Whether `source` starts with the whole words of `value`, reading each
/// [`LINE_HYPHEN`] as nothing or as a space.
fn starts_with_words(source: &str, value: &str) -> bool {
    let mut source = source.chars();
    let mut value = value.chars().peekable();
    while value.peek().is_some() {
        match source.next() {
            Some(LINE_HYPHEN) => {
                value.next_if_eq(&' ');
            }
            Some(c) if value.next() == Some(c) => {}
            _ => return false,
        }
    }
    source.next() == Some(' ')
}

/// Like [`words`], but keeps each [`LINE_HYPHEN`] inside a word.
fn source_words(text: &str) -> String {
    text.split(|c: char| !c.is_alphanumeric() && c != LINE_HYPHEN)
        .map(|word| word.trim_matches(LINE_HYPHEN).to_lowercase())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

/// The words (runs of letters and digits) of `text`, lowercase, joined by
/// single spaces.
pub(super) fn words(text: &str) -> String {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_lowercase)
        .collect::<Vec<_>>()
        .join(" ")
}

/// Every text value of the CV with its path, such as
/// `experience[0].highlights[1]`, in CV order.
pub(super) fn labelled_texts(content: &CvContent) -> Vec<(String, &str)> {
    let mut out: Vec<(String, &str)> = Vec::new();
    push(&mut out, "name".into(), &content.name);
    push(&mut out, "headline".into(), &content.headline);
    push(&mut out, "summary".into(), &content.summary);
    let contact = &content.contact;
    push(&mut out, "contact.email".into(), &contact.email);
    push(&mut out, "contact.phone".into(), &contact.phone);
    push(&mut out, "contact.location".into(), &contact.location);
    push(&mut out, "contact.linkedin".into(), &contact.linkedin);
    push_all(&mut out, "contact.websites", &contact.websites);
    for (i, job) in content.experience.iter().enumerate() {
        let path = format!("experience[{i}]");
        push(&mut out, format!("{path}.title"), &job.title);
        push(&mut out, format!("{path}.employer"), &job.employer);
        push(&mut out, format!("{path}.location"), &job.location);
        push(&mut out, format!("{path}.start"), &job.start);
        push(&mut out, format!("{path}.end"), &job.end);
        push_all(&mut out, &format!("{path}.highlights"), &job.highlights);
    }
    for (i, school) in content.education.iter().enumerate() {
        let path = format!("education[{i}]");
        push(
            &mut out,
            format!("{path}.qualification"),
            &school.qualification,
        );
        push(&mut out, format!("{path}.institution"), &school.institution);
        push(&mut out, format!("{path}.location"), &school.location);
        push(&mut out, format!("{path}.start"), &school.start);
        push(&mut out, format!("{path}.end"), &school.end);
        push_all(&mut out, &format!("{path}.details"), &school.details);
    }
    push_all(&mut out, "skills", &content.skills);
    for (i, language) in content.languages.iter().enumerate() {
        push(
            &mut out,
            format!("languages[{i}].language"),
            &language.language,
        );
        push(&mut out, format!("languages[{i}].level"), &language.level);
    }
    for (i, cert) in content.certifications.iter().enumerate() {
        push(&mut out, format!("certifications[{i}].name"), &cert.name);
        push(
            &mut out,
            format!("certifications[{i}].issuer"),
            &cert.issuer,
        );
        push(&mut out, format!("certifications[{i}].date"), &cert.date);
    }
    for (i, project) in content.projects.iter().enumerate() {
        push(&mut out, format!("projects[{i}].name"), &project.name);
        push(&mut out, format!("projects[{i}].link"), &project.link);
        push_all(
            &mut out,
            &format!("projects[{i}].highlights"),
            &project.highlights,
        );
    }
    for (i, section) in content.other_sections.iter().enumerate() {
        push(
            &mut out,
            format!("otherSections[{i}].heading"),
            &section.heading,
        );
        push_all(
            &mut out,
            &format!("otherSections[{i}].items"),
            &section.items,
        );
    }
    out
}

fn push<'a>(out: &mut Vec<(String, &'a str)>, path: String, value: &'a Option<String>) {
    if let Some(value) = value {
        out.push((path, value));
    }
}

fn push_all<'a>(out: &mut Vec<(String, &'a str)>, path: &str, values: &'a [String]) {
    out.extend(
        values
            .iter()
            .enumerate()
            .map(|(i, value)| (format!("{path}[{i}]"), value.as_str())),
    );
}

/// Removes every value that is not in `source`, and every entry left with
/// nothing in it. Returns what was removed.
pub(super) fn verify(content: &mut CvContent, source: &SourceText) -> Vec<RemovedValue> {
    let mut check = Verifier {
        source,
        removed: Vec::new(),
    };
    check.one(&mut content.name, "name");
    check.one(&mut content.headline, "headline");
    let contact = &mut content.contact;
    check.one(&mut contact.email, "contact.email");
    check.one(&mut contact.phone, "contact.phone");
    check.one(&mut contact.location, "contact.location");
    check.one(&mut contact.linkedin, "contact.linkedin");
    check.list(&mut contact.websites, "contact.websites");
    check.one(&mut content.summary, "summary");

    check.entries(
        &mut content.experience,
        "experience",
        |check, entry, path| {
            check.one(&mut entry.title, &format!("{path}.title"));
            check.one(&mut entry.employer, &format!("{path}.employer"));
            check.one(&mut entry.location, &format!("{path}.location"));
            check.one(&mut entry.start, &format!("{path}.start"));
            check.one(&mut entry.end, &format!("{path}.end"));
            check.list(&mut entry.highlights, &format!("{path}.highlights"));
            entry.title.is_some() || entry.employer.is_some() || !entry.highlights.is_empty()
        },
    );
    check.entries(&mut content.education, "education", |check, entry, path| {
        check.one(&mut entry.qualification, &format!("{path}.qualification"));
        check.one(&mut entry.institution, &format!("{path}.institution"));
        check.one(&mut entry.location, &format!("{path}.location"));
        check.one(&mut entry.start, &format!("{path}.start"));
        check.one(&mut entry.end, &format!("{path}.end"));
        check.list(&mut entry.details, &format!("{path}.details"));
        entry.qualification.is_some() || entry.institution.is_some()
    });
    check.list(&mut content.skills, "skills");
    check.entries(
        &mut content.skill_groups,
        "skillGroups",
        |check, entry, path| {
            check.one(&mut entry.name, &format!("{path}.name"));
            check.list(&mut entry.skills, &format!("{path}.skills"));
            !entry.skills.is_empty()
        },
    );
    list_every_skill_once(content);
    check.entries(&mut content.languages, "languages", |check, entry, path| {
        check.one(&mut entry.language, &format!("{path}.language"));
        check.one(&mut entry.level, &format!("{path}.level"));
        entry.language.is_some()
    });
    check.entries(
        &mut content.certifications,
        "certifications",
        |check, entry, path| {
            check.one(&mut entry.name, &format!("{path}.name"));
            check.one(&mut entry.issuer, &format!("{path}.issuer"));
            check.one(&mut entry.date, &format!("{path}.date"));
            entry.name.is_some()
        },
    );
    check.entries(&mut content.projects, "projects", |check, entry, path| {
        check.one(&mut entry.name, &format!("{path}.name"));
        check.one(&mut entry.link, &format!("{path}.link"));
        check.list(&mut entry.highlights, &format!("{path}.highlights"));
        entry.name.is_some() || !entry.highlights.is_empty()
    });
    check.entries(
        &mut content.other_sections,
        "otherSections",
        |check, entry, path| {
            check.one(&mut entry.heading, &format!("{path}.heading"));
            check.list(&mut entry.items, &format!("{path}.items"));
            !entry.items.is_empty()
        },
    );
    check.removed
}

/// Makes `skills` hold every skill once, also those listed in groups.
fn list_every_skill_once(content: &mut CvContent) {
    let grouped = content.skill_groups.iter().flat_map(|group| &group.skills);
    let mut all: Vec<String> = Vec::new();
    for skill in content.skills.iter().chain(grouped) {
        // Not `words`: "C", "C++" and "C#" are different skills.
        if !all.iter().any(|s| s.to_lowercase() == skill.to_lowercase()) {
            all.push(skill.clone());
        }
    }
    content.skills = all;
}

/// The CV's lines that are in none of the fields of `content`, so that
/// nothing goes missing unnoticed. Lines next to each other are joined. A
/// line counts as there when at least half of it, in one piece, is.
pub(super) fn missing_lines<'a>(
    lines: impl IntoIterator<Item = &'a str>,
    content: &CvContent,
) -> Vec<String> {
    let mut kept = String::new();
    for (_, text) in labelled_texts(content) {
        kept.push_str(text);
        kept.push(' ');
    }
    for group in &content.skill_groups {
        for text in group.name.iter().chain(&group.skills) {
            kept.push_str(text);
            kept.push(' ');
        }
    }
    let kept = format!(" {} ", words(&kept));

    let mut missing: Vec<String> = Vec::new();
    let mut open = false;
    for line in lines {
        let own = words(line);
        let own: Vec<&str> = own.split_whitespace().collect();
        let found = own.len() < 2
            || own
                .windows(own.len().div_ceil(2))
                .any(|part| kept.contains(&format!(" {} ", part.join(" "))));
        match missing.last_mut() {
            _ if found => {}
            Some(previous) if open => {
                previous.push('\n');
                previous.push_str(line);
            }
            _ => missing.push(line.to_string()),
        }
        open = !found;
    }
    missing.iter().map(|lines| join_wrapped(lines)).collect()
}

struct Verifier<'a> {
    source: &'a SourceText,
    removed: Vec<RemovedValue>,
}

impl Verifier<'_> {
    /// Keeps `value` only if it is in the CV. Blank values are dropped
    /// silently.
    fn one(&mut self, value: &mut Option<String>, path: &str) {
        let Some(text) = value.take() else {
            return;
        };
        // Text the PDF wrapped over lines is one line in the CV's meaning.
        let text = join_wrapped(&text);
        if text.is_empty() {
            return;
        }
        if self.source.contains(&text) {
            *value = Some(text);
        } else {
            self.removed.push(RemovedValue {
                path: path.to_string(),
                value: text,
            });
        }
    }

    /// Keeps the items of `values` that are in the CV, and joins an item
    /// that is only the wrapped rest of the one before it back onto it.
    fn list(&mut self, values: &mut Vec<String>, path: &str) {
        let items = std::mem::take(values);
        for (index, item) in items.into_iter().enumerate() {
            let mut slot = Some(item);
            self.one(&mut slot, &format!("{path}[{index}]"));
            let Some(item) = slot else { continue };
            match values.last_mut() {
                Some(previous) if self.continues(previous, &item) => {
                    previous.push(' ');
                    previous.push_str(&item);
                }
                _ => values.push(item),
            }
        }
    }

    /// Whether `item` is the rest of `previous`, split off at a line break:
    /// it starts in lowercase, `previous` doesn't end a sentence, `item`
    /// is not known to start an item of its own, and the CV has the two right after each other.
    fn continues(&self, previous: &str, item: &str) -> bool {
        item.starts_with(char::is_lowercase)
            && !previous.ends_with(['.', '!', '?', ':', ';'])
            && !self.source.starts_item(item)
            && self.source.contains(&format!("{previous} {item}"))
    }

    /// Verifies each entry with `verify_entry`, which returns whether the
    /// entry still has enough in it to keep. Paths use the entry's index
    /// in the model's reply.
    fn entries<T>(
        &mut self,
        entries: &mut Vec<T>,
        path: &str,
        mut verify_entry: impl FnMut(&mut Self, &mut T, &str) -> bool,
    ) {
        let items = std::mem::take(entries);
        for (index, mut entry) in items.into_iter().enumerate() {
            if verify_entry(self, &mut entry, &format!("{path}[{index}]")) {
                entries.push(entry);
            }
        }
    }
}

/// Runs the ruleset's content checks on verified contents, with feedback in
/// `language`. Paths use the positions in the verified contents.
pub(super) fn check(
    content: &CvContent,
    rules: &Ruleset,
    language: Language,
) -> Result<Vec<ContentFinding>, SectionError> {
    let rule = |id: &str| {
        rules
            .content_check(id)
            .ok_or_else(|| SectionError::InvalidRuleset(format!("no content check `{id}`")))
    };
    let mut findings = Vec::new();

    for (index, job) in content.experience.iter().enumerate() {
        let path = format!("experience[{index}]");
        let subject = job.title.clone().or_else(|| job.employer.clone());
        if job.start.is_none() && job.end.is_none() {
            findings.push(finding(
                rule("experience_missing_dates")?,
                &path,
                subject.clone(),
                language,
            )?);
        }
        if job.title.is_none() || job.employer.is_none() {
            findings.push(finding(
                rule("experience_missing_title")?,
                &path,
                subject.clone(),
                language,
            )?);
        }
        if job.highlights.is_empty() {
            findings.push(finding(
                rule("experience_no_highlights")?,
                &path,
                subject.clone(),
                language,
            )?);
        }
        let first_person = rule("first_person")?;
        for (line, highlight) in job.highlights.iter().enumerate() {
            if first_person
                .phrases
                .iter()
                .any(|phrase| contains_phrase(highlight, phrase))
            {
                findings.push(finding(
                    first_person,
                    &format!("{path}.highlights[{line}]"),
                    Some(highlight.clone()),
                    language,
                )?);
            }
        }
    }
    for (index, school) in content.education.iter().enumerate() {
        if school.start.is_none() && school.end.is_none() {
            let subject = school
                .qualification
                .clone()
                .or_else(|| school.institution.clone());
            findings.push(finding(
                rule("education_missing_dates")?,
                &format!("education[{index}]"),
                subject,
                language,
            )?);
        }
    }

    // Stable: equal severities keep the CV's order.
    findings.sort_by_key(|f| f.severity);
    Ok(findings)
}

fn finding(
    rule: &ContentCheckRule,
    path: &str,
    subject: Option<String>,
    language: Language,
) -> Result<ContentFinding, SectionError> {
    let text = rule.feedback.text(language).ok_or_else(|| {
        SectionError::InvalidRuleset(format!("{} has no {language:?} feedback", rule.id))
    })?;
    Ok(ContentFinding {
        rule_id: format!("content.{}", rule.id),
        severity: rule.severity,
        path: path.to_string(),
        subject,
        title: text.title.clone(),
        why: text.why.clone(),
        fix: text.fix.clone(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const CV: &[&str] = &[
        "Jane Example",
        "jane@example.com | +358 40 123 4567 | Helsinki",
        "WORK EXPERIENCE",
        "Senior Engineer, Acme Oy",
        "Jan 2022 – Present",
        "• Rewrote the reporting jobs, cutting run time",
        "from 4 hours to 20 minutes.",
        "• I led the develop-",
        "ment of the billing service.",
        "Engineer, Example Ltd",
        "EDUCATION",
        "MSc Computer Science, University of Helsinki",
        "SKILLS",
        "Rust · PostgreSQL · Kubernetes",
    ];

    fn source() -> SourceText {
        SourceText::new(CV.iter().copied())
    }

    fn rules() -> &'static Ruleset {
        super::super::ruleset::rules().expect("ruleset loads")
    }

    #[test]
    fn a_hyphen_at_a_line_end_may_stay_or_go() {
        let source = SourceText::new([
            "rakensi mobiili-",
            "sovelluksen ja Java-",
            "palvelun sekä develop-",
            "ment work",
        ]);

        assert!(source.contains("rakensi mobiili-sovelluksen ja Java-palvelun"));
        assert!(source.contains("sekä development work"));
        assert!(source.contains_form("Java"));
        assert!(!source.contains("rakensi mobiili"), "half a word");
        assert!(!source.contains("ment work"), "half a word");
        assert!(!source.contains("mobiili sovellus"));
    }

    #[test]
    fn lists_grouped_skills_once_and_keeps_the_groups() {
        let source = SourceText::new(["Languages: C++, C#, Go", "Backend: Go, SQL"]);
        let group = |name: &str, skills: &[&str]| SkillGroup {
            name: Some(name.into()),
            skills: skills.iter().map(|s| s.to_string()).collect(),
        };
        let mut content = CvContent {
            skill_groups: vec![
                group("Languages", &["C++", "C#", "Go"]),
                group("Backend", &["Go", "SQL", "Kafka"]),
                group("Cloud", &["AWS"]),
            ],
            ..CvContent::default()
        };

        let removed = verify(&mut content, &source);

        assert_eq!(content.skills, ["C++", "C#", "Go", "SQL"]);
        assert_eq!(
            content.skill_groups,
            [
                group("Languages", &["C++", "C#", "Go"]),
                group("Backend", &["Go", "SQL"])
            ]
        );
        assert_eq!(removed.len(), 3, "{removed:?}");
    }

    #[test]
    fn reports_lines_that_are_in_no_field() {
        let content = CvContent {
            experience: vec![ExperienceEntry {
                title: Some("Developer".into()),
                employer: Some("Acme".into()),
                highlights: vec!["Built the portal in React".into()],
                ..ExperienceEntry::default()
            }],
            ..CvContent::default()
        };

        let missing = missing_lines(
            [
                "Developer, Acme",
                "Built the portal",
                "in React",
                "Led a team of four and the road-",
                "map of the product",
                "Page",
            ],
            &content,
        );

        assert_eq!(
            missing,
            ["Led a team of four and the roadmap of the product"]
        );
    }

    #[test]
    fn finds_values_across_lines_and_punctuation() {
        let source = source();

        assert!(source.contains("Jane Example"));
        assert!(source.contains("JANE@EXAMPLE.COM"));
        assert!(source.contains("+358 40 123 4567"));
        assert!(source.contains("Jan 2022 - Present"));
        assert!(
            source.contains(
                "Rewrote the reporting jobs, cutting run time from 4 hours to 20 minutes."
            )
        );
        assert!(source.contains("I led the development of the billing service."));
        assert!(source.contains("PostgreSQL"));
    }

    #[test]
    fn does_not_find_what_is_not_there() {
        let source = source();

        assert!(!source.contains("Python"));
        assert!(!source.contains("Senior Engineer, Google"));
        // Words in a different order are a different claim.
        assert!(!source.contains("Acme Oy Senior Engineer"));
        // Rewording is not allowed either.
        assert!(!source.contains("Rewrote reporting jobs"));
        assert!(!source.contains("Hel"));
        assert!(!source.contains(" – "));
        assert!(!source.contains(""));
    }

    #[test]
    fn verify_joins_text_the_pdf_wrapped() {
        let source = SourceText::new([
            "Engineer",
            "• Built the billing service in Rust and moved",
            "payments to the new provider",
            "• cut cloud costs",
            "• Led develop-",
            "ment of the mobile app",
        ]);
        let mut content = CvContent {
            summary: Some("Built the billing\nservice in Rust".into()),
            experience: vec![ExperienceEntry {
                title: Some("Engineer".into()),
                highlights: vec![
                    "Built the billing service in Rust and moved".into(),
                    "payments to the new provider".into(),
                    "cut cloud costs".into(),
                    "Led develop-\nment of the mobile app".into(),
                ],
                ..ExperienceEntry::default()
            }],
            ..CvContent::default()
        };

        let removed = verify(&mut content, &source);

        assert!(removed.is_empty(), "{removed:?}");
        assert_eq!(
            content.summary.as_deref(),
            Some("Built the billing service in Rust")
        );
        assert_eq!(
            content.experience[0].highlights,
            [
                "Built the billing service in Rust and moved payments to the new provider",
                // Its own bullet point, though lowercase.
                "cut cloud costs",
                "Led development of the mobile app",
            ]
        );
    }

    #[test]
    fn verify_removes_invented_values_and_empty_entries() {
        let mut content = CvContent {
            name: Some("Jane Example".into()),
            headline: Some("Rust expert".into()),
            contact: ContactDetails {
                email: Some("jane@example.com".into()),
                linkedin: Some("linkedin.com/in/jane".into()),
                ..ContactDetails::default()
            },
            experience: vec![
                ExperienceEntry {
                    title: Some("Senior Engineer".into()),
                    employer: Some("Acme Oy".into()),
                    start: Some("Jan 2022".into()),
                    end: Some("Present".into()),
                    highlights: vec![
                        "Rewrote the reporting jobs, cutting run time from 4 hours to 20 minutes."
                            .into(),
                        "Increased revenue by 40%.".into(),
                    ],
                    ..ExperienceEntry::default()
                },
                ExperienceEntry {
                    title: Some("CTO".into()),
                    employer: Some("Invented Inc".into()),
                    ..ExperienceEntry::default()
                },
            ],
            skills: vec!["Rust".into(), "Go".into(), "  ".into()],
            ..CvContent::default()
        };

        let removed = verify(&mut content, &source());

        let paths: Vec<&str> = removed.iter().map(|r| r.path.as_str()).collect();
        assert_eq!(
            paths,
            [
                "headline",
                "contact.linkedin",
                "experience[0].highlights[1]",
                "experience[1].title",
                "experience[1].employer",
                "skills[1]",
            ]
        );
        assert_eq!(content.name.as_deref(), Some("Jane Example"));
        assert_eq!(content.headline, None);
        assert_eq!(content.contact.linkedin, None);
        assert_eq!(content.experience.len(), 1);
        assert_eq!(content.experience[0].highlights.len(), 1);
        assert_eq!(content.skills, ["Rust"]);
    }

    #[test]
    fn checks_entries_and_bullet_points() {
        let content = CvContent {
            experience: vec![
                ExperienceEntry {
                    title: Some("Senior Engineer".into()),
                    employer: Some("Acme Oy".into()),
                    start: Some("Jan 2022".into()),
                    highlights: vec!["I led the development of the billing service.".into()],
                    ..ExperienceEntry::default()
                },
                ExperienceEntry {
                    title: Some("Engineer".into()),
                    ..ExperienceEntry::default()
                },
            ],
            education: vec![EducationEntry {
                qualification: Some("MSc Computer Science".into()),
                ..EducationEntry::default()
            }],
            ..CvContent::default()
        };

        let findings = check(&content, rules(), Language::En).expect("checks");

        let summary: Vec<(&str, &str)> = findings
            .iter()
            .map(|f| (f.rule_id.as_str(), f.path.as_str()))
            .collect();
        assert_eq!(
            summary,
            [
                ("content.experience_missing_dates", "experience[1]"),
                ("content.experience_missing_title", "experience[1]"),
                ("content.first_person", "experience[0].highlights[0]"),
                ("content.experience_no_highlights", "experience[1]"),
                ("content.education_missing_dates", "education[0]"),
            ]
        );
        assert_eq!(findings[0].subject.as_deref(), Some("Engineer"));
        assert_eq!(findings[0].severity, Severity::Warning);
        assert_eq!(findings[0].title, "Add dates to this job");
    }

    #[test]
    fn a_complete_entry_has_no_findings() {
        let content = CvContent {
            experience: vec![ExperienceEntry {
                title: Some("Senior Engineer".into()),
                employer: Some("Acme Oy".into()),
                start: Some("Jan 2022".into()),
                end: Some("Present".into()),
                highlights: vec!["Rewrote the reporting jobs.".into()],
                ..ExperienceEntry::default()
            }],
            ..CvContent::default()
        };

        assert!(
            check(&content, rules(), Language::Fi)
                .expect("checks")
                .is_empty()
        );
    }
}
