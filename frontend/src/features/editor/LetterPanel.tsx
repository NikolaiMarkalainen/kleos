import { useId, useState, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { writeLetters } from '../../api/letter'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import { cn } from '../../utils/cn'
import { textareaRows } from '../../utils/textareaRows'
import { AiStatus } from './AiStatus'
import { contentFromDraft } from './content'
import type { ResumeDraft } from './draft'
import { fieldClasses, LETTER_HEADING_ID } from './fields'
import { JobAdField } from './JobAdField'
import type { ResumeLanguage } from './language'
import { LanguagePicker } from './LanguagePicker'
import { answersToSend, type EditorAction } from './review'

const labelClasses = 'block font-mono text-xs tracking-widest text-ink-400 uppercase'

type LetterPanelProps = {
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
  onPrint: (language: ResumeLanguage) => void
}

/** Cover letters in Finnish and English for the pasted job ad, to edit, copy or save as PDF. */
export function LetterPanel({ draft, dispatch, onPrint }: LetterPanelProps) {
  const { t } = useTranslation('editor')
  const { state, run, cancel } = useCancellableRequest()
  const id = useId()
  const [language, setLanguage] = useState<ResumeLanguage>(draft.language)
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null)

  const jobAd = draft.jobAd?.trim() ?? ''
  const motivation = draft.motivation ?? ''
  const letters = draft.letters
  const letter = letters?.[language]
  const name = draft.header.split('\n')[0].trim()
  const toCheck = (letter?.toCheck ?? []).filter((term) =>
    `${letter?.subject}\n${letter?.body}`.includes(term),
  )

  function write() {
    const { content, targets } = contentFromDraft(draft)
    const answers = answersToSend(draft, targets)
    void run(
      (signal) =>
        writeLetters(
          {
            content,
            jobDescription: jobAd,
            ...(answers.length > 0 && { answers }),
            ...(motivation.trim() && { motivation: motivation.trim() }),
          },
          signal,
        ),
      ({ fi, en }) => {
        setCopied(null)
        dispatch({ type: 'letters', letters: { jobAd, fi, en } })
      },
    )
  }

  async function copy() {
    if (!letter) return
    try {
      await navigator.clipboard.writeText([letter.body.trim(), name].filter(Boolean).join('\n'))
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }

  return (
    <section
      aria-labelledby={LETTER_HEADING_ID}
      className="rounded-md border border-ink-700 bg-ink-900 p-4"
    >
      <h2 id={LETTER_HEADING_ID} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
        {t('letter.heading')}
      </h2>
      <p className="mt-1 text-sm text-ink-200">{t('letter.intro')}</p>

      {/* The same job ad as in the tailor panel: pasting it in one place is enough. */}
      <JobAdField
        label={t('letter.jobAd')}
        hint={t('letter.jobAdHint')}
        value={draft.jobAd ?? ''}
        onChange={(text) => dispatch({ type: 'jobAd', text })}
      />
      <label htmlFor={`${id}-why`} className={cn(labelClasses, 'mt-4')}>
        {t('letter.motivationLabel')}
      </label>
      <textarea
        id={`${id}-why`}
        value={motivation}
        rows={3}
        maxLength={1500}
        aria-describedby={`${id}-why-hint`}
        onChange={(event) => dispatch({ type: 'motivation', text: event.target.value })}
        className={cn(fieldClasses, 'mt-2 resize-y leading-relaxed')}
      />
      <p id={`${id}-why-hint`} className="mt-1 text-xs text-ink-400">
        {t('letter.motivationHint')}
      </p>
      <AiStatus state={state} working={t('letter.working')} onCancel={cancel}>
        {letters ? (
          <SecondaryButton disabled={!jobAd} onClick={write}>{t('letter.again')}</SecondaryButton>
        ) : (
          <PrimaryButton size="sm" withArrow disabled={!jobAd} onClick={write}>
            {t('letter.button')}
          </PrimaryButton>
        )}
      </AiStatus>
      {!jobAd && <p className="mt-2 text-sm text-ink-200">{t('letter.needAd')}</p>}

      {letters && letter && (
        <div className="mt-5 space-y-4 border-t border-ink-700 pt-4">
          {letters.jobAd !== jobAd && <p className="text-sm text-ink-200">{t('letter.stale')}</p>}
          <LanguagePicker
            language={language}
            legend={t('letter.languageLegend')}
            onChange={(next) => {
              setLanguage(next)
              setCopied(null)
            }}
          />
          <div>
            <label htmlFor={`${id}-subject`} className={labelClasses}>
              {t('letter.subject')}
            </label>
            <input
              id={`${id}-subject`}
              lang={language}
              value={letter.subject}
              onChange={(event) =>
                dispatch({ type: 'letter', language, field: 'subject', text: event.target.value })
              }
              className={cn(fieldClasses, 'mt-2 min-h-11')}
            />
          </div>
          <div>
            <label htmlFor={`${id}-body`} className={labelClasses}>
              {t('letter.body')}
            </label>
            <textarea
              id={`${id}-body`}
              lang={language}
              value={letter.body}
              rows={textareaRows(letter.body, 10, 24)}
              aria-describedby={`${id}-body-hint`}
              onChange={(event) =>
                dispatch({ type: 'letter', language, field: 'body', text: event.target.value })
              }
              className={cn(fieldClasses, 'mt-2 max-h-[70vh] resize-y leading-relaxed field-sizing-content')}
            />
            <p id={`${id}-body-hint`} className="mt-1 text-xs text-ink-400">
              {t('letter.bodyHint')}
            </p>
          </div>
          {toCheck.length > 0 && (
            <p className="text-sm text-ink-50">{t('letter.toCheck', { terms: toCheck.join(', ') })}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton onClick={() => onPrint(language)}>{t('letter.print')}</SecondaryButton>
            <SecondaryButton onClick={() => void copy()}>{t('letter.copy')}</SecondaryButton>
            <p role="status" className="text-sm text-ink-200">
              {copied && t(`letter.copied.${copied}`)}
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
