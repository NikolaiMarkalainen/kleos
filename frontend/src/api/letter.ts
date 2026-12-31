import type { CoverLetters, LetterRequest } from '../types/letter'
import { requestJson } from './client'

/**
 * Asks the AI for a cover letter in Finnish and English (`POST /api/cv/cover-letter`).
 * Slow (often 15–60 s), so pass a `signal` to cancel.
 */
export function writeLetters(request: LetterRequest, signal?: AbortSignal): Promise<CoverLetters> {
  return requestJson<CoverLetters>('/api/cv/cover-letter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
}
