import type { TranslateRequest, Translation } from '../types/translate'
import { requestJson } from './client'

/**
 * Asks the AI to translate the resume's texts (`POST /api/cv/translate`). Slow (often
 * 15–60 s), so pass a `signal` to cancel.
 */
export function translateTexts(request: TranslateRequest, signal?: AbortSignal): Promise<Translation> {
  return requestJson<Translation>('/api/cv/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
}
