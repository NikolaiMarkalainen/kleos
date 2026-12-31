import type { CvContent, TokenUsage } from './extract'

/** Mirror of the backend's `Trends` (core/ `cv_core::cv::trends`), from `POST /api/cv/trends`. */
export type SkillIdea = {
  skill: string
  /** `may_have`: likely used already, only missing from the resume. */
  fit: 'may_have' | 'learn'
  reason: string
  relatedSkill: string
  sourceTitle: string
  sourceUrl: string
}

export type Trends = { ideas: SkillIdea[]; usage: TokenUsage }

export type TrendsRequest = { content: CvContent; jobKeywords?: string[] }
