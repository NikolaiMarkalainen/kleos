import type { CvSections } from '../types/cv'
import { postPdf } from './upload'

/**
 * Uploads a resume PDF and returns its sections plus suggestions about them
 * (`POST /api/cv/sections`). Nothing is stored on the server.
 * Throws a `PdfApiError` on failure.
 */
export function checkSections(file: File, signal?: AbortSignal): Promise<CvSections> {
  return postPdf<CvSections>('/api/cv/sections', file, signal)
}
