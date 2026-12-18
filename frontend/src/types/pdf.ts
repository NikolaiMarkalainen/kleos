/**
 * Mirror of the backend's `ParsedPdf` (core/ `cv_core::ParsedPdf`), as returned by
 * `POST /api/pdf/parse`. Positions are in PDF points from the page's top-left corner.
 * Do not change this shape on the frontend alone.
 */

export type BoundingBox = {
  x0: number
  y0: number
  x1: number
  y1: number
}

export type PdfLine = {
  text: string
  bbox: BoundingBox
}

export type PdfBlock = {
  /** Text flow index on the page: roughly a column or region. */
  flow: number
  bbox: BoundingBox
  lines: PdfLine[]
}

export type PdfPage = {
  /** 1-based page number. */
  number: number
  width: number
  height: number
  blocks: PdfBlock[]
  /** Reading-order text: lines joined by "\n", blocks by a blank line. */
  text: string
  /** Text in the PDF's stored order (roughly what a simple ATS reads), or null. */
  streamText: string | null
}

export type ParsedPdf = {
  pageCount: number
  pages: PdfPage[]
  /** False for a scanned or image-only PDF: not an error, but an ATS problem. */
  hasExtractableText: boolean
}

/** Error codes `POST /api/pdf/parse` can answer with. */
export type PdfParseErrorCode =
  | 'missing_file'
  | 'empty_file'
  | 'bad_upload'
  | 'file_too_large'
  | 'not_pdf'
  | 'encrypted_pdf'
  | 'malformed_pdf'
  | 'no_pages'
  | 'pdf_timeout'
  | 'too_much_text'
  | 'internal_error'
  /** Only from `/api/cv/sections` with a `lang` it does not support: a bug on our side. */
  | 'unsupported_language'
