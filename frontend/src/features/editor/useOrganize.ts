import { useCallback, useEffect, useRef, type Dispatch } from 'react'
import { extractCv } from '../../api/extract'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import type { DraftAction, ResumeDraft } from './draft'
import { draftFromExtraction } from './organize'

/** Sends the resume PDF to the AI step and puts the organized draft in place. */
export function useOrganize(draft: ResumeDraft, dispatch: Dispatch<DraftAction>) {
  const { state, run, cancel } = useCancellableRequest()
  // The draft as it is when the answer comes back, not when the request started.
  const latest = useRef(draft)
  useEffect(() => {
    latest.current = draft
  }, [draft])

  const organize = useCallback(
    (file: File) =>
      run(
        (signal) => extractCv(file, signal),
        (extraction) =>
          dispatch({ type: 'organize', draft: draftFromExtraction(extraction, latest.current) }),
      ),
    [run, dispatch],
  )

  return { state, organize, cancel }
}
