import { useRef, type ChangeEvent, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { uploadedFileFor } from '../upload/uploadedFile'
import { stillMissing } from './content'
import type { DraftAction, ResumeDraft } from './draft'
import { useOrganize } from './useOrganize'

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

type OrganizePanelProps = {
  reportId: string
  draft: ResumeDraft
  dispatch: Dispatch<DraftAction>
}

/**
 * The optional AI step: sorts the resume into entries on request. Shows progress with a
 * cancel button, explains failures, and offers undo once done.
 */
export function OrganizePanel({ reportId, draft, dispatch }: OrganizePanelProps) {
  const { t } = useTranslation('editor')
  const { t: tUpload } = useTranslation('upload')
  const { state, organize, cancel } = useOrganize(draft, dispatch)
  const fileInput = useRef<HTMLInputElement>(null)
  const file = uploadedFileFor(reportId)
  const organized = draft.beforeOrganize !== undefined
  const missing = stillMissing(draft)

  function start() {
    if (file) void organize(file)
    else fileInput.current?.click()
  }

  function fileChosen(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (chosen) void organize(chosen)
  }

  function errorMessage(code: string) {
    if ((organizeErrors as readonly string[]).includes(code)) {
      return t(`organize.errors.${code as (typeof organizeErrors)[number]}`)
    }
    if ((uploadErrors as readonly string[]).includes(code)) {
      return tUpload(`errors.${code as (typeof uploadErrors)[number]}`)
    }
    return tUpload('errors.generic')
  }

  return (
    <section
      aria-labelledby="editor-organize-heading"
      className="rounded-md border border-ink-700 bg-ink-900 p-4"
    >
      <h2 id="editor-organize-heading" className="text-lg font-semibold">
        {t('organize.heading')}
      </h2>

      <div aria-live="polite">
        {state.status === 'working' ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink-700 border-t-signal motion-reduce:animate-none"
            />
            <p className="flex-1 text-sm text-ink-200">{t('organize.working')}</p>
            <SecondaryButton onClick={cancel}>{t('organize.cancel')}</SecondaryButton>
          </div>
        ) : organized ? (
          <div className="mt-2 space-y-2 text-sm">
            <p className="flex gap-2 text-ink-50">
              <span aria-hidden="true" className="text-signal">
                ✓
              </span>
              {t('organize.done')}
            </p>
            {(draft.leftOut ?? 0) > 0 && (
              <p className="text-ink-200">{t('organize.leftOut', { count: draft.leftOut })}</p>
            )}
            {missing.length > 0 && (
              <div className="rounded-md border border-ink-700 p-3">
                <p className="flex gap-2 text-ink-50">
                  <span aria-hidden="true" className={severityStyle.critical.text}>
                    {severityStyle.critical.icon}
                  </span>
                  {t('organize.missing', { count: missing.length })}
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-200">
                  {missing.map((line) => (
                    <li key={line} lang={draft.language}>
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <SecondaryButton onClick={() => dispatch({ type: 'undoOrganize' })}>
              {t('organize.undo')}
            </SecondaryButton>
          </div>
        ) : (
          <div className="mt-2 space-y-3">
            <p className="text-sm text-ink-200">{t('organize.intro')}</p>
            {state.status === 'failed' && (
              <p role="alert" className="flex gap-2 text-sm text-ink-50">
                <span aria-hidden="true" className={severityStyle.critical.text}>
                  {severityStyle.critical.icon}
                </span>
                {errorMessage(state.errorCode)}
              </p>
            )}
            {!file && <p className="text-sm text-ink-200">{t('organize.needFile')}</p>}
            <PrimaryButton size="sm" withArrow onClick={start}>
              {state.status === 'failed'
                ? t('organize.retry')
                : file
                  ? t('organize.button')
                  : t('organize.chooseFile')}
            </PrimaryButton>
          </div>
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={fileChosen}
        data-testid="organize-file-input"
      />
    </section>
  )
}
