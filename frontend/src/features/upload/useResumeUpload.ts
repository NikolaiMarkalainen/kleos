import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { checkSections } from '../../api/cv'
import type { CvSections } from '../../types/cv'

export type UploadState =
  | { status: 'idle' }
  | { status: 'reading'; fileName: string }
  | { status: 'done'; fileName: string; result: CvSections }
  | { status: 'failed'; fileName: string; errorCode: string }

/**
 * Sends a resume PDF to the API for checking and tracks the report.
 * A new upload cancels one still in flight, and so does unmounting.
 */
export function useResumeUpload() {
  const [state, setState] = useState<UploadState>({ status: 'idle' })
  const inFlight = useRef<AbortController | null>(null)

  useEffect(() => () => inFlight.current?.abort(), [])

  const upload = useCallback(async (file: File) => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    setState({ status: 'reading', fileName: file.name })

    try {
      const result = await checkSections(file, controller.signal)
      if (!controller.signal.aborted) setState({ status: 'done', fileName: file.name, result })
    } catch (error) {
      if (controller.signal.aborted) return
      const errorCode = error instanceof ApiError ? error.code : 'generic'
      setState({ status: 'failed', fileName: file.name, errorCode })
    }
  }, [])

  return { state, upload }
}
