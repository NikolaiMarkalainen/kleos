import type { TokenUsage } from './extract'

/** Mirror of the backend's `Repo` (server/ `github`), from `POST /api/github/repos`. */
export type Repo = {
  /** `owner/name`. */
  id: string
  name: string
  description: string | null
  language: string | null
  pushedAt: string | null
}

/** Mirror of the backend's `ProjectDescription` (core/ `cv_core::cv::projects`). */
export type ProjectDescription = {
  id: string
  name: string
  technologies: string[]
  highlights: string[]
  /** Names, numbers and roles that are not in the repository. */
  toCheck: string[]
}

export type ProjectDescriptions = { projects: ProjectDescription[]; usage: TokenUsage }
