import type { Profile, ProfileRequest } from '../types/profile'
import { requestJson } from './client'

/**
 * Asks the AI for a profile in the resume's `language` (`POST /api/cv/profile?lang=`).
 * Slow (often 5–20 s), so pass a `signal` to cancel.
 */
export function writeProfile(
  request: ProfileRequest,
  language: 'en' | 'fi',
  signal?: AbortSignal,
): Promise<Profile> {
  return requestJson<Profile>(`/api/cv/profile?lang=${language}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
}
