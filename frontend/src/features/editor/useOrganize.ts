import { useCallback, useEffect, useRef, useState, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { extractCv } from '../../api/extract'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import type { DraftAction, ResumeDraft } from './draft'
import { draftFromExtraction } from './organize'

/** Which panel asked for it: that one shows the progress and any error. */
type StartedBy = 'organize' | 'tailor'

export type Organizer = ReturnType<typeof useOrganize>

/** Sends the resume PDF to the AI step and puts the organized draft in place. */
export function useOrganize(draft: ResumeDraft, dispatch: Dispatch<DraftAction>) {
  const { state, run, cancel } = useCancellableRequest()
  const [startedBy, setStartedBy] = useState<StartedBy>('organize')
  // The draft as it is when the answer comes back, not when the request started.
  const latest = useRef(draft)
  useEffect(() => {
    latest.current = draft
  }, [draft])

  /** Gives the organized draft, or null when it failed or was cancelled. */
  const organize = useCallback(
    async (file: File, by: StartedBy): Promise<ResumeDraft | null> => {
      setStartedBy(by)
      let organized: ResumeDraft | null = null
      await run(
        (signal) => extractCv(file, signal),
        (extraction) => {
          organized = draftFromExtraction(extraction, latest.current)
          dispatch({ type: 'organize', draft: organized })
        },
      )
      return organized
    },
    [run, dispatch],
  )

  return { state, startedBy, organize, cancel }
}

/** Codes with their own message here; upload errors reuse the upload screen's messages. */
const organizeErrors = [
  'ai_unavailable',
  'ai_not_installed',
  'ai_not_signed_in',
  'ai_busy',
  'ai_failed',
  'rate_limited',
  'no_text',
  'cv_too_long',
] as const
const uploadErrors = [
  'not_pdf',
  'file_too_large',
  'empty_file',
  'encrypted_pdf',
  'malformed_pdf',
  'no_pages',
  'pdf_timeout',
  'too_much_text',
  'network_error',
] as const

/** Explains why organizing failed, from the error code. */
export function useOrganizeErrorText() {
  const { t } = useTranslation('editor')
  const { t: tUpload } = useTranslation('upload')
  return (code: string) => {
    if ((organizeErrors as readonly string[]).includes(code)) {
      return t(`organize.errors.${code as (typeof organizeErrors)[number]}`)
    }
    if ((uploadErrors as readonly string[]).includes(code)) {
      return tUpload(`errors.${code as (typeof uploadErrors)[number]}`)
    }
    return tUpload('errors.generic')
  }
}
