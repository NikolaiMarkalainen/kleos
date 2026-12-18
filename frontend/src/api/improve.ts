import type { FeedbackLanguage } from '../types/cv'
import type { ImproveRequest, Improvement } from '../types/improve'
import { requestJson } from './client'

/**
 * Asks the AI for better wording (`POST /api/cv/improve?lang=`), optionally tailored to a
 * job ad, which also gives a keyword match. For review only: nothing is changed by the call.
 * Slow (often 10–30 s), so pass a `signal` to cancel.
 */
export function improveCv(
  request: ImproveRequest,
  signal?: AbortSignal,
  language: FeedbackLanguage = 'en',
): Promise<Improvement> {
  return requestJson<Improvement>(`/api/cv/improve?lang=${language}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
}
