//! UI-free core library for CV Adjuster.
//!
//! The library owns the product logic (PDF parsing and CV sections now; CV
//! audit and job tailoring later). It has no web or UI code: the `server/` crate exposes
//! it over HTTP.

pub mod cv;
pub mod llm;
pub mod pdf;

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
mod util;

pub use cv::{
    Answer, Certification, Checklist, ContactDetails, ContactField, ContactFieldCheck,
    ContentFinding, CvContent, CvSections, EducationEntry, ExperienceEntry, ExtractError,
    Extraction, IdeaFit, Importance, ImproveError, ImproveOptions, Improvement, JobKeyword,
    JobMatch, Keyword, KeywordImportance, KeywordKind, Language, LanguageSkill, MAX_JOB_CHARS,
    OtherSection, Project, Proposal, ProposalQuestion, RejectReason, RejectedProposal,
    RemovedValue, Section, SectionBlock, SectionCheck, SectionError, SectionKind, Severity,
    SkillGroup, SkillIdea, SourceLine, Suggestion, SuggestionAction, Trends, TrendsError,
    extract_content, improve_content, split_sections, suggest_skills,
};
pub use pdf::{
    BoundingBox, ParsedPdf, PdfOptions, PdfPage, PdfParseError, TextBlock, TextLine, parse_pdf,
    parse_pdf_with,
};
