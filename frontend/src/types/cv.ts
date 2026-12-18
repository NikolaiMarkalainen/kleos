import type { BoundingBox } from './pdf'

/**
 * Mirror of the backend's `CvSections` (core/ `cv_core::CvSections`), as returned by
 * `POST /api/cv/sections`. Do not change this shape on the frontend alone.
 */

/** What a section is about. `other` = a heading the ruleset does not know. */
export type SectionKind =
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'contact'
  | 'projects'
  | 'languages'
  | 'certifications'
  | 'awards'
  | 'volunteering'
  | 'interests'
  | 'references'
  | 'other'

/** A line of the resume exactly as extracted, with where it is. */
export type SourceLine = {
  /** 1-based page number. */
  page: number
  text: string
  bbox: BoundingBox
}

/** Lines that belong together within a section. */
export type SectionBlock = {
  lines: SourceLine[]
}

export type Section = {
  kind: SectionKind
  /** The heading line, as written in the resume. */
  heading: SourceLine
  /** Whether the heading is one ATS software commonly recognizes. */
  standardHeading: boolean
  blocks: SectionBlock[]
}

/** How much a section or contact detail matters, per the backend's ruleset. */
export type Importance = 'required' | 'recommended' | 'optional'

/** How urgent a finding is. */
export type Severity = 'critical' | 'warning' | 'suggestion'

export type ContactField = 'email' | 'phone' | 'location' | 'linkedin' | 'website'

/** Languages the backend writes its feedback in (`?lang=`) and recognizes resumes in. */
export type FeedbackLanguage = 'en' | 'fi'

/** What every suggestion carries: ready-to-show feedback in the requested language. */
type SuggestionFeedback = {
  /** Stable id of the rule, e.g. `missing_section.skills`. */
  ruleId: string
  severity: Severity
  title: string
  why: string
  fix: string
}

/** A finding about the resume, with what to do about it. Sorted most severe first. */
export type SectionSuggestion = SuggestionFeedback &
  (
    | { type: 'add_section'; kind: SectionKind; importance: Importance }
    | { type: 'add_contact_field'; field: ContactField; importance: Importance }
    | { type: 'rename_heading'; heading: string; page: number }
    /** A line the resume should leave out, such as a date of birth. */
    | { type: 'remove_content'; page: number; text: string }
  )

/** Which sections and contact details the resume has. Always lists every kind and field. */
export type Checklist = {
  sections: { kind: SectionKind; importance: Importance; present: boolean }[]
  contactFields: {
    field: ContactField
    importance: Importance
    present: boolean
    /** Page it was found on; null when missing. */
    page: number | null
  }[]
}

export type CvSections = {
  /** Version of the ruleset used. */
  rulesetVersion: number
  /** The language the resume seems to be written in. */
  language: FeedbackLanguage
  /** Blocks before the first heading: usually the name and contact details. */
  header: SectionBlock[]
  /** The sections in reading order. */
  sections: Section[]
  checklist: Checklist
  /** Findings, most severe first. */
  suggestions: SectionSuggestion[]
}
