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

/** A suggested change to the resume's sections. */
export type SectionSuggestion =
  | { type: 'add_section'; kind: SectionKind }
  | { type: 'rename_heading'; heading: string; page: number }

export type CvSections = {
  /** Version of the heading ruleset used. */
  rulesetVersion: number
  /** Blocks before the first heading: usually the name and contact details. */
  header: SectionBlock[]
  /** The sections in reading order. */
  sections: Section[]
  suggestions: SectionSuggestion[]
}
