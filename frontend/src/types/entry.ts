import type { TokenUsage } from './extract'

/** Mirror of the backend's `EntryText`: one job or project, without contact details. */
export type EntryText = {
  title: string | null
  organization: string | null
  location: string | null
  start: string | null
  end: string | null
  highlights: string[]
}

export type EntryRequest = {
  entry: EntryText
  jobDescription?: string
  instructions?: string
}

/** Mirror of the backend's `EntryRewrite`, from `POST /api/cv/entry`. */
export type EntryRewrite = {
  /** The whole new description, one point each. */
  highlights: string[]
  /** What changed. */
  reason: string
  /** Names, numbers and roles that are not in the user's own words. */
  toCheck: string[]
  usage: TokenUsage
}
