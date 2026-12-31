import type { ResumeLanguage } from '../features/editor/language'
import type { TokenUsage } from './extract'

/** Mirror of the backend's translation (core/ `cv_core::cv::translate`), `POST /api/cv/translate`. */
export type TextItem = { path: string; text: string }

export type TranslatedItem = TextItem & {
  /** The translation was missing or changed the facts, so `text` is the original. */
  kept: boolean
  /** Names and roles that differ from the original, for the user to look at. */
  toCheck: string[]
}

export type TranslateRequest = { items: TextItem[]; to: ResumeLanguage }

export type Translation = { items: TranslatedItem[]; usage: TokenUsage }
