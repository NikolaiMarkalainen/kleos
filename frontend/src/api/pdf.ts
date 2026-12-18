import type { ParsedPdf, PdfParseErrorCode } from '../types/pdf'
import { ApiError, requestJson } from './client'

/** Largest PDF the API accepts (matches the server's `MAX_UPLOAD_BYTES`). */
export const MAX_PDF_BYTES = 10 * 1024 * 1024

/** The multipart field the API reads the PDF from. */
const FILE_FIELD = 'file'

export type PdfApiError = ApiError<PdfParseErrorCode>

/**
 * Uploads a PDF and returns its extracted text and layout.
 * Too-large files are rejected here, before anything is sent.
 * Throws a {@link PdfApiError} on failure.
 */
export async function parsePdf(file: File, signal?: AbortSignal): Promise<ParsedPdf> {
  if (file.size > MAX_PDF_BYTES) {
    throw new ApiError<PdfParseErrorCode>('file_too_large', 'the file is larger than 10 MiB', 413)
  }
  const form = new FormData()
  form.append(FILE_FIELD, file)
  // No Content-Type header: the browser sets it, including the multipart boundary.
  return requestJson<ParsedPdf, PdfParseErrorCode>('/api/pdf/parse', {
    method: 'POST',
    body: form,
    signal,
  })
}
