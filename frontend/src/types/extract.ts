import type { FeedbackLanguage, Severity } from './cv'

/**
 * Mirror of the backend's `Extraction` (core/ `cv_core::cv::extract`), as returned by
 * `POST /api/cv/extract`. Every value is text found in the resume itself; missing = null / [].
 */

export type ContactDetails = {
  email: string | null
  phone: string | null
  location: string | null
  linkedin: string | null
  websites: string[]
}

export type ExperienceEntry = {
  title: string | null
  employer: string | null
  location: string | null
  /** As written in the resume, e.g. "01/2022". */
  start: string | null
  end: string | null
  highlights: string[]
}

export type EducationEntry = {
  qualification: string | null
  institution: string | null
  location: string | null
  start: string | null
  end: string | null
  details: string[]
}

export type LanguageSkill = { language: string | null; level: string | null }
export type Certification = { name: string | null; issuer: string | null; date: string | null }
export type Project = { name: string | null; link: string | null; highlights: string[] }
export type OtherSection = { heading: string | null; items: string[] }

/** Skills under a label of their own ("Frontend: React, Redux"). */
export type SkillGroup = { name: string | null; skills: string[] }

export type CvContent = {
  name: string | null
  headline: string | null
  contact: ContactDetails
  summary: string | null
  experience: ExperienceEntry[]
  education: EducationEntry[]
  /** Every skill once, grouped or not. */
  skills: string[]
  skillGroups?: SkillGroup[]
  languages: LanguageSkill[]
  certifications: Certification[]
  projects: Project[]
  otherSections: OtherSection[]
}

/** Something the AI returned that is not in the resume, so it was left out. Never shown as fact. */
export type RemovedValue = { path: string; value: string }

/** A finding about one entry; `path` points into `content`, e.g. `experience[1].highlights[0]`. */
export type ContentFinding = {
  ruleId: string
  severity: Severity
  path: string
  /** What it is about, e.g. the job title. */
  subject: string | null
  title: string
  why: string
  fix: string
}

export type TokenUsage = { task: string; model: string; inputTokens: number; outputTokens: number }

export type Extraction = {
  rulesetVersion: number
  language: FeedbackLanguage
  content: CvContent
  removed: RemovedValue[]
  /** Lines of the resume that are in none of the fields. */
  missing?: string[]
  findings: ContentFinding[]
  usage: TokenUsage
}

/** Errors only `/api/cv/extract` gives, on top of the upload errors. */
export type ExtractErrorCode =
  | 'ai_unavailable'
  | 'ai_not_installed'
  | 'ai_not_signed_in'
  | 'ai_busy'
  | 'ai_failed'
  | 'rate_limited'
  | 'no_text'
  | 'cv_too_long'
