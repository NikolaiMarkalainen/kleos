import { useEffect, useRef, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { AuditReport } from './AuditReport'
import type { UploadState } from './useResumeUpload'

/** Error codes with their own message; anything else gets the generic one. */
const knownErrors = [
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

type KnownError = (typeof knownErrors)[number]

function isKnownError(code: string): code is KnownError {
  return (knownErrors as readonly string[]).includes(code)
}

type UploadStatusProps = {
  state: UploadState
  /** Opens the editor for the checked resume. */
  onEdit?: () => void
  /** Opens the editor and tailors the resume to this job ad. */
  onTailor?: (jobAd: string) => void
  /** Deletes the report and its edits from this tab. */
  onDelete?: () => void
  ref?: Ref<HTMLDivElement>
}

/**
 * Says what happened to the uploaded resume. Always rendered, so screen readers
 * announce each change through its live region.
 */
export function UploadStatus({ state, onEdit, onTailor, onDelete, ref }: UploadStatusProps) {
  const { t } = useTranslation('upload')
  const deletedRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    // The delete button is gone: keep focus on the confirmation instead of losing it.
    if (state.status === 'deleted') deletedRef.current?.focus()
  }, [state.status])

  return (
    <div ref={ref} aria-live="polite" className="mt-6 max-w-xl scroll-mt-24 empty:mt-0">
      {state.status === 'reading' && (
        <p className="flex items-center gap-3 text-ink-200">
          <span
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink-700 border-t-signal motion-reduce:animate-none"
          />
          {t('reading', { fileName: state.fileName })}
        </p>
      )}

      {state.status === 'deleted' && (
        <p ref={deletedRef} tabIndex={-1} className="flex gap-3 text-ink-50 focus:outline-none">
          <span aria-hidden="true" className="text-signal">
            ✓
          </span>
          {t('delete.done')}
        </p>
      )}

      {state.status === 'failed' && (
        <p role="alert" className="flex gap-3 text-ink-50">
          <span aria-hidden="true" className="text-critical">
            ▲
          </span>
          {t(`errors.${isKnownError(state.errorCode) ? state.errorCode : 'generic'}`)}
        </p>
      )}

      {state.status === 'done' && (
        <AuditReport
          fileName={state.fileName}
          result={state.result}
          onEdit={onEdit}
          onTailor={onTailor}
          onDelete={onDelete}
        />
      )}
    </div>
  )
}
