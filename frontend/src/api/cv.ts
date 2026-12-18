import type { CvSections, FeedbackLanguage } from '../types/cv'
import { postPdf } from './upload'

/**
 * Uploads a resume PDF and returns its sections, a checklist and findings, with the
 * findings' texts in `language` (`POST /api/cv/sections?lang=`). Nothing is stored.
 * Throws a `PdfApiError` on failure.
 */
export function checkSections(
  file: File,
  signal?: AbortSignal,
  language: FeedbackLanguage = 'en',
): Promise<CvSections> {
  return postPdf<CvSections>(`/api/cv/sections?lang=${language}`, file, signal)
}
