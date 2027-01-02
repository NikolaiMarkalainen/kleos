import { useId, useState, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { rewriteEntry } from '../../api/entry'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import type { EntryRewrite } from '../../types/entry'
import { cn } from '../../utils/cn'
import { AiStatus } from './AiStatus'
import { bulletLines } from './content'
import type { DraftAction, DraftEntry, ResumeDraft } from './draft'
import { fieldClasses, labelClasses } from './fields'

type DescriptionWriterProps = {
  draft: ResumeDraft
  sectionId: string
  entry: DraftEntry
  dispatch: Dispatch<DraftAction>
}

const orNull = (text: string) => text.trim() || null

/**
 * Rewrites the description of one job or project the way the user asks. Only a suggestion
 * until they use it. Only this entry is sent, so nothing from elsewhere is claimed for it.
 */
export function DescriptionWriter({ draft, sectionId, entry, dispatch }: DescriptionWriterProps) {
  const { t } = useTranslation('editor')
  const { state, run, cancel } = useCancellableRequest()
  const id = useId()
  const [wishes, setWishes] = useState('')
  const [suggestion, setSuggestion] = useState<(Pick<EntryRewrite, 'reason' | 'toCheck'> & { text: string }) | null>(null)
  /** The description before a suggestion replaced it, and the text that did. */
  const [replaced, setReplaced] = useState<{ before: string; after: string } | null>(null)
  const jobAd = draft.jobAd?.trim() ?? ''
  const highlights = bulletLines(suggestion?.text ?? entry.bullets)
  const toCheck = (suggestion?.toCheck ?? []).filter((term) => suggestion?.text.includes(term))

  function write() {
    void run(
      (signal) =>
        rewriteEntry(
          {
            entry: {
              title: orNull(entry.title),
              organization: orNull(entry.organization),
              location: orNull(entry.location),
              start: orNull(entry.start),
              end: orNull(entry.end),
              // The user's own text stays the source of facts, also for a second try.
              highlights: bulletLines(entry.bullets),
            },
            ...(jobAd && { jobDescription: jobAd }),
            ...(wishes.trim() && { instructions: wishes.trim() }),
          },
          draft.language,
          signal,
        ),
      ({ highlights: points, reason, toCheck: terms }) =>
        setSuggestion({ text: points.join('\n'), reason, toCheck: terms }),
    )
  }

  function setBullets(value: string) {
    dispatch({ type: 'entry', sectionId, entryId: entry.id, field: 'bullets', value })
  }

  function use() {
    if (!suggestion) return
    const after = suggestion.text.trim()
    setReplaced({ before: entry.bullets, after })
    setBullets(after)
    setSuggestion(null)
  }

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="mt-4 rounded-md border border-signal/40 bg-ink-950 p-3"
    >
      <h3 id={`${id}-heading`} className="text-sm font-semibold">
        {t('describe.heading')}
      </h3>
      <label htmlFor={`${id}-wishes`} className={cn(labelClasses, 'mt-3')}>
        {t('describe.wishes')}
      </label>
      <textarea
        id={`${id}-wishes`}
        value={wishes}
        rows={2}
        maxLength={1000}
        placeholder={t('describe.placeholder')}
        aria-describedby={`${id}-hint`}
        onChange={(event) => setWishes(event.target.value)}
        className={cn(fieldClasses, 'mt-1 resize-y leading-relaxed field-sizing-content')}
      />
      <p id={`${id}-hint`} className="mt-1 text-xs text-ink-400">
        {t('describe.hint')} {jobAd && t('profile.withAd')}
      </p>
      <AiStatus state={state} working={t('describe.working')} onCancel={cancel}>
        <PrimaryButton size="sm" disabled={highlights.length === 0 && !wishes.trim()} onClick={write}>
          {suggestion ? t('describe.again') : t('describe.button')}
        </PrimaryButton>
      </AiStatus>

      {suggestion && (
        <div className="mt-4 rounded-md border border-ink-700 bg-ink-900 p-3">
          <label htmlFor={`${id}-text`} className={labelClasses}>
            {t('describe.suggested')}
          </label>
          <textarea
            id={`${id}-text`}
            lang={draft.language}
            value={suggestion.text}
            rows={4}
            onChange={(event) => setSuggestion({ ...suggestion, text: event.target.value })}
            className={cn(fieldClasses, 'mt-1 resize-y leading-relaxed field-sizing-content')}
          />
          {suggestion.reason && <p className="mt-2 text-sm text-ink-200">{suggestion.reason}</p>}
          {toCheck.length > 0 && (
            <p className="mt-2 flex gap-2 text-sm text-ink-50">
              <span aria-hidden="true" className={severityStyle.warning.text}>
                {severityStyle.warning.icon}
              </span>
              {t('describe.toCheck', { terms: toCheck.join(', ') })}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <PrimaryButton size="sm" disabled={!suggestion.text.trim()} onClick={use}>
              {t('describe.use')}
            </PrimaryButton>
            <SecondaryButton onClick={() => setSuggestion(null)}>{t('profile.skip')}</SecondaryButton>
          </div>
        </div>
      )}

      {replaced && entry.bullets === replaced.after && (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-ink-200">
          {t('describe.used')}
          <SecondaryButton
            onClick={() => {
              setBullets(replaced.before)
              setReplaced(null)
            }}
          >
            {t('sections.undo')}
          </SecondaryButton>
        </p>
      )}
    </section>
  )
}
