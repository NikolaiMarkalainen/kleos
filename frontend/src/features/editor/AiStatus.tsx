import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import type { RequestState } from '../../hooks/useCancellableRequest'

const knownErrors = [
  'ai_not_installed',
  'ai_not_signed_in',
  'ai_unavailable',
  'ai_busy',
  'ai_failed',
  'rate_limited',
  'no_text',
  'cv_too_long',
  'job_too_long',
  'answers_too_long',
] as const

type AiStatusProps = {
  state: RequestState
  /** What to say while the request runs. */
  working: string
  onCancel: () => void
  /** The button that starts the request; hidden while it runs. */
  children: ReactNode
}

/** The state of one AI request: its error, progress with a cancel button, or its start button. */
export function AiStatus({ state, working, onCancel, children }: AiStatusProps) {
  const { t } = useTranslation('editor')
  const code = state.status === 'failed' ? state.errorCode : null
  const errorKey = knownErrors.find((known) => known === code) ?? 'generic'
  return (
    <div aria-live="polite" className="mt-3 space-y-3">
      {code !== null && (
        <p role="alert" className="flex gap-2 text-sm text-ink-50">
          <span aria-hidden="true" className={severityStyle.critical.text}>
            {severityStyle.critical.icon}
          </span>
          {t(`tailor.errors.${errorKey}`)}
        </p>
      )}
      {state.status === 'working' ? (
        <div className="flex flex-wrap items-center gap-3">
          <span
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink-700 border-t-signal motion-reduce:animate-none"
          />
          <p className="flex-1 text-sm text-ink-200">{working}</p>
          <SecondaryButton onClick={onCancel}>{t('tailor.cancel')}</SecondaryButton>
        </div>
      ) : (
        children
      )}
    </div>
  )
}
