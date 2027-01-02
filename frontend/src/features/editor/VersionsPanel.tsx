import type { Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { translateTexts } from '../../api/translate'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import { AiStatus } from './AiStatus'
import type { ResumeDraft } from './draft'
import { headingNames } from './language'
import { LanguagePicker } from './LanguagePicker'
import type { EditorAction } from './review'
import {
  isOtherVersionStale,
  openNotes,
  otherLanguage,
  textsToTranslate,
  translatedVersion,
} from './versions'

type VersionsPanelProps = {
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
}

/**
 * The resume in Finnish and English. Until there are two versions, the picker says which
 * language the resume is in; after that it switches between them.
 */
export function VersionsPanel({ draft, dispatch }: VersionsPanelProps) {
  const { t } = useTranslation('editor')
  const { state, run, cancel } = useCancellableRequest()
  const other = otherLanguage(draft.language)
  const language = t(`versions.languages.${other}`)
  const hasOther = draft.otherVersion !== undefined
  const items = textsToTranslate(draft)
  const undecided = draft.review?.items.some((item) => item.status === 'open') ?? false
  const notes = openNotes(draft)

  function translate() {
    void run(
      (signal) => translateTexts({ items, to: other }, signal),
      (result) => dispatch({ type: 'addVersion', version: translatedVersion(draft, result.items) }),
    )
  }

  return (
    <section
      aria-labelledby="editor-versions-heading"
      className="flex flex-col rounded-md border border-ink-700 bg-ink-900 p-4"
    >
      <h2 id="editor-versions-heading" className="text-lg font-semibold">
        {hasOther ? t('versions.both') : t('versions.heading', { language })}
      </h2>
      {hasOther && (
        <div className="mt-2">
          <LanguagePicker
            language={draft.language}
            legend={t('versions.pick')}
            disabled={state.status === 'working'}
            onChange={() => dispatch({ type: 'switchVersion' })}
          />
          <p className="mt-2 text-xs text-ink-400">{t('language.versionsHint')}</p>
        </div>
      )}

      {draft.translation ? (
        <p className="mt-3 text-sm text-ink-200">{t('versions.translated')}</p>
      ) : (
        items.length > 0 && (
          <>
            <p className="mt-3 text-sm text-ink-200">
              {!hasOther
                ? t('versions.intro', { language })
                : isOtherVersionStale(draft)
                  ? t('versions.stale', { language })
                  : t('versions.upToDate', { language })}
            </p>
            {undecided && <p className="mt-1 text-sm text-ink-200">{t('versions.undecided')}</p>}
            <AiStatus state={state} working={t('versions.working', { language })} onCancel={cancel}>
              {hasOther ? (
                isOtherVersionStale(draft) && (
                  <SecondaryButton onClick={translate}>
                    {t('versions.update', { language })}
                  </SecondaryButton>
                )
              ) : (
                <PrimaryButton size="sm" withArrow onClick={translate}>
                  {t('versions.create', { language })}
                </PrimaryButton>
              )}
            </AiStatus>
          </>
        )
      )}

      {notes.length > 0 && (
        <details open className="mt-3 rounded-md border border-ink-700 bg-ink-900 px-4 py-2 text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            {t('versions.notes', { count: notes.length })}
          </summary>
          <p className="text-ink-200">{t('versions.notesHint')}</p>
          <ul className="mt-2 max-h-72 space-y-3 overflow-y-auto pb-2">
            {notes.map((note, index) => (
              <li key={index} className="border-l-2 border-ink-700 pl-3">
                <p className="text-ink-50">{note.line}</p>
                <p className="mt-1 text-xs text-ink-400">
                  {note.kept
                    ? t('versions.kept')
                    : t('versions.differs', { terms: note.terms.join(', ') })}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Only which language the text is in: this translates nothing. */}
      {!hasOther && (
        <details className="mt-auto pt-3 text-sm">
          <summary className="min-h-11 cursor-pointer py-2 text-ink-200">
            {t('versions.detected', { language: t(`versions.languages.${draft.language}`) })}
          </summary>
          <LanguagePicker
            language={draft.language}
            disabled={state.status === 'working'}
            onChange={(next) =>
              dispatch({ type: 'language', language: next, names: headingNames(next) })
            }
          />
        </details>
      )}
    </section>
  )
}
