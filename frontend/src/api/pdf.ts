import type { ParsedPdf } from '../types/pdf'
import { postPdf } from './upload'

/**
 * Uploads a PDF and returns its extracted text and layout (`POST /api/pdf/parse`).
 * Throws a `PdfApiError` on failure.
 */
export function parsePdf(file: File, signal?: AbortSignal): Promise<ParsedPdf> {
  return postPdf<ParsedPdf>('/api/pdf/parse', file, signal)
}
