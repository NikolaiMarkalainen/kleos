import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { checkSections } from '../../api/cv'
import type { CvSections } from '../../types/cv'
import { clearDraft } from '../editor/savedDraft'
import { clearLastReport, loadLastReport, saveLastReport } from './lastReport'
import { forgetUploadedFile, rememberUploadedFile } from './uploadedFile'

export type UploadState =
  | { status: 'idle' }
  | { status: 'reading'; fileName: string }
  | { status: 'done'; fileName: string; result: CvSections }
  | { status: 'failed'; fileName: string; errorCode: string }
  /** The user deleted the report (and any edits) from this tab. */
  | { status: 'deleted' }

function initialState(): UploadState {
  const last = loadLastReport()
  return last ? { status: 'done', fileName: last.fileName, result: last.result } : { status: 'idle' }
}

/**
 * Sends a resume PDF to the API for checking and tracks the report.
 * The latest report is kept in this browser tab (for the editor page, and coming back to it).
 * A new upload cancels one still in flight, and so does unmounting.
 */
export function useResumeUpload() {
  const [state, setState] = useState<UploadState>(initialState)
  const inFlight = useRef<AbortController | null>(null)

  useEffect(() => () => inFlight.current?.abort(), [])

  const upload = useCallback(async (file: File) => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    setState({ status: 'reading', fileName: file.name })

    try {
      const result = await checkSections(file, controller.signal)
      if (controller.signal.aborted) return
      rememberUploadedFile(saveLastReport(file.name, result).id, file)
      setState({ status: 'done', fileName: file.name, result })
    } catch (error) {
      if (controller.signal.aborted) return
      const errorCode = error instanceof ApiError ? error.code : 'generic'
      setState({ status: 'failed', fileName: file.name, errorCode })
    }
  }, [])

  /** Deletes the report and the editor's draft from this tab. Nothing is kept on the server. */
  const deleteReport = useCallback(() => {
    inFlight.current?.abort()
    clearLastReport()
    clearDraft()
    forgetUploadedFile()
    setState({ status: 'deleted' })
  }, [])

  return { state, upload, deleteReport }
}
