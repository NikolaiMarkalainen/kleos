import type { ProjectDescriptions, Repo } from '../types/projects'
import { requestJson } from './client'

function post(body: unknown, signal?: AbortSignal): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }
}

/** The public repositories of a GitHub user, latest change first (`POST /api/github/repos`). */
export async function listRepos(user: string, signal?: AbortSignal): Promise<Repo[]> {
  return (await requestJson<{ repos: Repo[] }>('/api/github/repos', post({ user }, signal))).repos
}

/**
 * Has the AI describe repositories (`owner/name`) for a resume written in `language`
 * (`POST /api/cv/projects?lang=`). Slow (often 10–30 s), so pass a `signal` to cancel.
 */
export function describeRepos(
  repos: string[],
  language: 'en' | 'fi',
  signal?: AbortSignal,
): Promise<ProjectDescriptions> {
  return requestJson<ProjectDescriptions>(`/api/cv/projects?lang=${language}`, post({ repos }, signal))
}
