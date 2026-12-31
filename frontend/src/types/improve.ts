import type { FeedbackLanguage } from './cv'
import type { CvContent, TokenUsage } from './extract'

/**
 * Mirror of the backend's `POST /api/cv/improve` answer: proposed rewrites for review only.
 * Nothing is applied on the server. `path` indexes into the `content` that was sent.
 */

export type Proposal = {
  id: string
  /** `headline`, `summary`, `experience[N].highlights[M]` or `projects[N].highlights[M]`. */
  path: string
  /** The text now; `null` when the proposal adds something new (a summary). */
  original: string | null
  proposed: string
  reason: string
  /** Paths of the resume text the proposal is based on. */
  basedOn: string[]
}

/** Where the AI wanted a fact it didn't have, e.g. a number. */
export type ImproveQuestion = { path: string; question: string }

export type KeywordKind =
  | 'hard_skill'
  | 'soft_skill'
  | 'qualification'
  | 'job_title'
  | 'language'
  | 'other'

export type JobKeyword = {
  /** In its basic form, e.g. "Linux". */
  term: string
  /** As the job ad writes it, e.g. "Linuxista". */
  quote?: string
  aliases?: string[]
  equivalents?: string[]
  kind: KeywordKind
  importance: 'required' | 'preferred'
  found: boolean
  /** The resume's own spelling of the same name, when it differs from the job ad's. */
  matchedAs: string | null
  foundIn: string[]
}

export type JobMatch = {
  /** 0–100; required keywords count double. */
  score: number
  requiredFound: number
  requiredTotal: number
  preferredFound: number
  preferredTotal: number
  /** Required ones first. */
  keywords: JobKeyword[]
}

export type Improvement = {
  language: FeedbackLanguage
  proposals: Proposal[]
  questions: ImproveQuestion[]
  /** Proposals the server held back (they added facts); never shown as suggestions. */
  rejected: unknown[]
  /** Only when a job ad was sent. */
  jobMatch: JobMatch | null
  usage: TokenUsage
}

/** The user's answer to a question: a fact the rewrites may use. */
export type ImproveAnswer = { path: string; question: string; answer: string }

export type ImproveRequest = {
  content: CvContent
  jobDescription?: string
  answers?: ImproveAnswer[]
  /** The job ad's keywords from an earlier match, so that scores can be compared. */
  keywords?: JobKeyword[]
}

/** Longest job ad the API takes. */
export const MAX_JOB_AD_CHARS = 15_000
