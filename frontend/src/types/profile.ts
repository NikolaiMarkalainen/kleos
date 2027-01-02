import type { CvContent, TokenUsage } from './extract'
import type { ImproveAnswer } from './improve'

/** Mirror of the backend's `Profile` (core/ `cv_core::cv::profile`), from `POST /api/cv/profile`. */
export type Profile = {
  text: string
  /** What it leads with and why. */
  reason: string
  /** Names, numbers and roles that are not in the user's own words. */
  toCheck: string[]
  usage: TokenUsage
}

export type ProfileRequest = {
  content: CvContent
  jobDescription?: string
  answers?: ImproveAnswer[]
  instructions?: string
  /** Names of jobs and projects to bring out. */
  bringOut?: string[]
  /** An earlier suggestion to change. */
  draft?: string
}
