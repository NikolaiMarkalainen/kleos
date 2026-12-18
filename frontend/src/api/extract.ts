import type { FeedbackLanguage } from '../types/cv'
import type { Extraction } from '../types/extract'
import { postPdf } from './upload'

/**
 * Has the AI sort a resume PDF into fields (`POST /api/cv/extract?lang=`): name, contact,
 * jobs, education and more, each checked against the resume's own text, plus findings about
 * single entries. Slow (one AI call, often several seconds), so pass a `signal` to cancel.
 * Throws an `ApiError` with an upload or `ExtractErrorCode` code.
 */
export function extractCv(
  file: File,
  signal?: AbortSignal,
  language: FeedbackLanguage = 'en',
): Promise<Extraction> {
  return postPdf<Extraction>(`/api/cv/extract?lang=${language}`, file, signal)
}
