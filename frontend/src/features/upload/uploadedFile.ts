/**
 * The PDF behind the latest report, kept in memory only (never in storage): the editor sends
 * it again when the user asks the AI to organize it. Gone after a reload, when the user is
 * asked to choose the file again.
 */
let latest: { reportId: string; file: File } | null = null

export function rememberUploadedFile(reportId: string, file: File) {
  latest = { reportId, file }
}

/** The PDF for `reportId`, if this page still has it. */
export function uploadedFileFor(reportId: string): File | null {
  return latest?.reportId === reportId ? latest.file : null
}

export function forgetUploadedFile() {
  latest = null
}
