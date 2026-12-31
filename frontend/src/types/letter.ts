import type { CvContent, TokenUsage } from './extract'
import type { ImproveAnswer } from './improve'

/** Mirror of the backend's cover letters (core/ `cv_core::cv::letter`), `POST /api/cv/cover-letter`. */
export type Letter = {
  subject: string
  /** Greeting, paragraphs and closing words, a blank line between; without the name. */
  body: string
  /** Names and numbers that are in neither the resume nor the job ad. */
  toCheck: string[]
}

export type CoverLetters = { fi: Letter; en: Letter; usage: TokenUsage }

export type LetterRequest = {
  content: CvContent
  jobDescription: string
  answers?: ImproveAnswer[]
  motivation?: string
}
