import { useRef, type ChangeEvent, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { uploadedFileFor } from '../upload/uploadedFile'
import { stillMissing } from './content'
import type { DraftAction, ResumeDraft } from './draft'
import { useOrganizeErrorText, type Organizer } from './useOrganize'

type OrganizePanelProps = {
  reportId: string
  draft: ResumeDraft
  dispatch: Dispatch<DraftAction>
  organizer: Organizer
}

/**
 * The optional AI step: sorts the resume into entries on request. Shows progress with a
 * cancel button, explains failures, and offers undo once done.
 */
export function OrganizePanel({ reportId, draft, dispatch, organizer }: OrganizePanelProps) {
  const { t } = useTranslation('editor')
  const errorText = useOrganizeErrorText()
  const { organize, cancel, startedBy } = organizer
  const state = startedBy === 'organize' ? organizer.state : ({ status: 'idle' } as const)
  const fileInput = useRef<HTMLInputElement>(null)
  const file = uploadedFileFor(reportId)
  const organized = draft.beforeOrganize !== undefined
  const missing = stillMissing(draft)

  function start() {
    if (file) void organize(file, 'organize')
    else fileInput.current?.click()
  }

  function fileChosen(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (chosen) void organize(chosen, 'organize')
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
                  {missing.map((line, index) => (
                    <li key={index} lang={draft.language}>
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
                {errorText(state.errorCode)}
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
