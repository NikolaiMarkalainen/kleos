import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'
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
  ref?: Ref<HTMLDivElement>
}

/**
 * Says what happened to the uploaded resume. Always rendered, so screen readers
 * announce each change through its live region.
 */
export function UploadStatus({ state, ref }: UploadStatusProps) {
  const { t } = useTranslation('upload')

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

      {state.status === 'failed' && (
        <p role="alert" className="flex gap-3 text-ink-50">
          <span aria-hidden="true" className="text-critical">
            ▲
          </span>
          {t(`errors.${isKnownError(state.errorCode) ? state.errorCode : 'generic'}`)}
        </p>
      )}

      {state.status === 'done' && (
        <div className="space-y-3">
          <p className="flex gap-3 text-ink-50">
            <span aria-hidden="true" className="text-signal">
              ✓
            </span>
            {t('success', { count: state.result.pageCount, fileName: state.fileName })}
          </p>

          {!state.result.hasExtractableText && (
            <p className="flex gap-3 text-ink-50">
              <span aria-hidden="true" className="text-warning">
                ◆
              </span>
              {t('noText')}
            </p>
          )}

          {state.result.hasExtractableText && (
            <details className="rounded-md border border-ink-700 bg-ink-900">
              <summary className="flex min-h-11 cursor-pointer items-center px-4 font-mono text-sm text-ink-200 hover:text-ink-50 focus-visible:outline-2 focus-visible:outline-signal">
                {t('previewToggle')}
              </summary>
              <div className="max-h-72 space-y-4 overflow-auto border-t border-ink-700 p-4">
                {state.result.pages.map((page) => (
                  <section key={page.number} aria-label={t('pageLabel', { number: page.number })}>
                    <p className="font-mono text-xs tracking-widest text-ink-400 uppercase">
                      {t('pageLabel', { number: page.number })}
                    </p>
                    <pre className="mt-2 font-mono text-sm whitespace-pre-wrap text-ink-200">
                      {page.text}
                    </pre>
                  </section>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
