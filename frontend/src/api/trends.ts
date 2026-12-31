import type { FeedbackLanguage } from '../types/cv'
import type { Trends, TrendsRequest } from '../types/trends'
import { requestJson } from './client'

/**
 * Asks the AI to search the web for skills in demand that suit the resume
 * (`POST /api/cv/trends?lang=`). Slow (often 15–60 s), so pass a `signal` to cancel.
 */
export function findTrends(
  request: TrendsRequest,
  signal?: AbortSignal,
  language: FeedbackLanguage = 'en',
): Promise<Trends> {
  return requestJson<Trends>(`/api/cv/trends?lang=${language}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
}
