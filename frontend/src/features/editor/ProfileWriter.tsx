import { useId, useState, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { writeProfile } from '../../api/profile'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import type { Profile } from '../../types/profile'
import { cn } from '../../utils/cn'
import { AiStatus } from './AiStatus'
import { contentFromDraft } from './content'
import type { DraftSection, ResumeDraft } from './draft'
import { fieldClasses, JOB_AD_FIELD_ID, labelClasses } from './fields'
import { useGoTo } from './places'
import { answersToSend, type EditorAction } from './review'

type ProfileWriterProps = {
  draft: ResumeDraft
  section: DraftSection
  dispatch: Dispatch<EditorAction>
}

/** The jobs and projects that can be brought out, by the name the resume gives them. */
function choices(draft: ResumeDraft) {
  return draft.sections
    .filter((s) => s.kind === 'projects' || s.kind === 'experience')
    .flatMap((s) =>
      (s.entries ?? []).map((e) => ({
        id: e.id,
        name:
          s.kind === 'projects'
            ? e.title.split(' | ')[0].trim()
            : [e.title, e.organization].map((text) => text.trim()).filter(Boolean).join(', '),
      })),
    )
    .filter((choice) => choice.name)
}

/**
 * Writes the profile from the whole resume, the job ad and what the user asks for. It is only
 * a suggestion until they use it, and can be changed with new instructions or by hand.
 */
export function ProfileWriter({ draft, section, dispatch }: ProfileWriterProps) {
  const { t } = useTranslation('editor')
  const goTo = useGoTo()
  const { state, run, cancel } = useCancellableRequest()
  const id = useId()
  const [picked, setPicked] = useState<string[]>([])
  const [suggestion, setSuggestion] = useState<Profile | null>(null)
  /** The profile before a suggestion replaced it, and the text that did. */
  const [replaced, setReplaced] = useState<{ before: string; after: string } | null>(null)
  const notes = draft.profileNotes ?? ''
  const jobAd = draft.jobAd?.trim() ?? ''
  const options = choices(draft)
  const toCheck = (suggestion?.toCheck ?? []).filter((term) => suggestion?.text.includes(term))

  function write() {
    const { content, targets } = contentFromDraft(draft)
    const answers = answersToSend(draft, targets)
    const bringOut = options.filter((o) => picked.includes(o.id)).map((o) => o.name)
    void run(
      (signal) =>
        writeProfile(
          {
            content,
            ...(jobAd && { jobDescription: jobAd }),
            ...(answers.length > 0 && { answers }),
            ...(notes.trim() && { instructions: notes.trim() }),
            ...(bringOut.length > 0 && { bringOut }),
            ...(suggestion?.text.trim() && { draft: suggestion.text.trim() }),
          },
          draft.language,
          signal,
        ),
      setSuggestion,
    )
  }

  function setBody(text: string) {
    dispatch({ type: 'body', id: section.id, text })
  }

  function use() {
    if (!suggestion) return
    const after = suggestion.text.trim()
    setReplaced({ before: section.body, after })
    setBody(after)
    setSuggestion(null)
  }

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="mt-4 rounded-md border border-signal/40 bg-ink-950 p-3"
    >
      <h3 id={`${id}-heading`} className="text-sm font-semibold">
        {t('profile.heading')}
      </h3>
      <p className="mt-1 text-sm text-ink-200">{t('profile.intro')}</p>

      <label htmlFor={`${id}-notes`} className={cn(labelClasses, 'mt-3')}>
        {t('profile.notes')}
      </label>
      <textarea
        id={`${id}-notes`}
        value={notes}
        rows={2}
        maxLength={1000}
        placeholder={t('profile.notesPlaceholder')}
        aria-describedby={`${id}-notes-hint`}
        onChange={(event) => dispatch({ type: 'profileNotes', text: event.target.value })}
        className={cn(fieldClasses, 'mt-1 resize-y leading-relaxed field-sizing-content')}
      />
      <p id={`${id}-notes-hint`} className="mt-1 text-xs text-ink-400">
        {t('profile.notesHint')}
      </p>

      {options.length > 0 && (
        <fieldset className="mt-3">
          <legend className={labelClasses}>{t('profile.bringOut')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {options.map((option) => {
              const checked = picked.includes(option.id)
              return (
                <label
                  key={option.id}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm',
                    checked ? 'border-signal text-ink-50' : 'border-ink-700 text-ink-200',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setPicked(
                        checked ? picked.filter((p) => p !== option.id) : [...picked, option.id],
                      )
                    }
                    className="size-4 shrink-0 accent-signal"
                  />
                  <span className="min-w-0 break-words">{option.name}</span>
                </label>
              )
            })}
          </div>
        </fieldset>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-200">
        <p>{jobAd ? t('profile.withAd') : t('profile.withoutAd')}</p>
        <SecondaryButton onClick={() => goTo(JOB_AD_FIELD_ID)}>
          {jobAd ? t('profile.changeAd') : t('profile.addAd')}
        </SecondaryButton>
      </div>

      <AiStatus state={state} working={t('profile.working')} onCancel={cancel}>
        <PrimaryButton size="sm" onClick={write}>
          {suggestion ? t('profile.again') : t('profile.button')}
        </PrimaryButton>
      </AiStatus>

      {suggestion && (
        <div className="mt-4 rounded-md border border-ink-700 bg-ink-900 p-3">
          <label htmlFor={`${id}-text`} className={labelClasses}>
            {t('profile.suggested')}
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
              {t('profile.toCheck', { terms: toCheck.join(', ') })}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <PrimaryButton size="sm" disabled={!suggestion.text.trim()} onClick={use}>
              {t('profile.use')}
            </PrimaryButton>
            <SecondaryButton onClick={() => setSuggestion(null)}>{t('profile.skip')}</SecondaryButton>
          </div>
        </div>
      )}

      {replaced && section.body === replaced.after && (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-ink-200">
          {t('profile.used')}
          <SecondaryButton
            onClick={() => {
              setBody(replaced.before)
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
