import type { EntryRequest, EntryRewrite } from '../types/entry'
import { requestJson } from './client'

/**
 * Asks the AI for a new description of one job or project in the resume's `language`
 * (`POST /api/cv/entry?lang=`). Slow (often 5–20 s), so pass a `signal` to cancel.
 */
export function rewriteEntry(
  request: EntryRequest,
  language: 'en' | 'fi',
  signal?: AbortSignal,
): Promise<EntryRewrite> {
  return requestJson<EntryRewrite>(`/api/cv/entry?lang=${language}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
}
