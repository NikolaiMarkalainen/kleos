import { useEffect, useId, useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '../../components/Logo'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { CvSections } from '../../types/cv'
import { cn } from '../../utils/cn'
import { textareaRows } from '../../utils/textareaRows'
import {
  draftFromSections,
  standardKinds,
  type DraftSection,
  type ResumeDraft,
  type StandardKind,
} from './draft'
import { EditorSuggestions } from './EditorSuggestions'
import { editorReducer } from './review'
import { EDITOR_HEADING_ID, fieldClasses, HEADER_FIELD_ID } from './fields'
import { OrganizePanel } from './OrganizePanel'
import { PhotoField } from './PhotoField'
import { detectLanguage, headingName, headingNames, headingOptionLabel } from './language'
import { LanguagePicker } from './LanguagePicker'
import { ResumePreview } from './ResumePreview'
import { loadDraft, saveDraft } from './savedDraft'
import { SectionEditor } from './SectionEditor'
import { TailorPanel } from './TailorPanel'

type EditorScreenProps = {
  /** Which upload this is; a saved draft is only restored for the same one. */
  reportId: string
  fileName: string
  report: CvSections
  onBack: () => void
}

type Removed = { section: DraftSection; index: number }

const labelClasses = 'block font-mono text-xs tracking-widest text-ink-400 uppercase'

/**
 * Edit the uploaded resume section by section, with the report's suggestions next to it
 * and a live preview. Everything stays in memory: nothing is sent or saved.
 */
export function EditorScreen({ reportId, fileName, report, onBack }: EditorScreenProps) {
  const { t } = useTranslation('editor')
  const [draft, dispatch] = useReducer(
    editorReducer,
    report,
    (cv) => loadDraft(reportId) ?? draftFromSections(cv, detectLanguage(cv)),
  )
  const [removed, setRemoved] = useState<Removed | null>(null)
  const undoRef = useRef<HTMLButtonElement>(null)
  const headerId = HEADER_FIELD_ID
  const headerHintId = useId()

  useEffect(() => {
    if (removed) undoRef.current?.focus()
  }, [removed])

  useEffect(() => {
    saveDraft(reportId, draft)
  }, [reportId, draft])

  function add(kind: StandardKind) {
    dispatch({ type: 'add', kind, heading: headingName(kind, draft.language) })
  }

  function remove(section: DraftSection) {
    const index = draft.sections.findIndex((s) => s.id === section.id)
    dispatch({ type: 'remove', id: section.id })
    setRemoved({ section, index })
  }

  function undoRemove() {
    if (!removed) return
    dispatch({ type: 'insert', ...removed })
    setRemoved(null)
  }

  return (
    <div className="min-h-screen bg-ink-950 bg-grid text-ink-50 print:min-h-0 print:bg-none print:bg-white">
      <header className="sticky top-0 z-10 border-b border-ink-800 bg-ink-950/90 backdrop-blur print:hidden">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-2 px-6 py-2 sm:gap-3 sm:px-10">
          <Logo />
          <SecondaryButton onClick={onBack} className="ml-auto">
            <span aria-hidden="true">←</span>
            <span className="sm:hidden">{t('backShort')}</span>
            <span className="hidden sm:inline">{t('back')}</span>
          </SecondaryButton>
          <PrimaryButton size="sm" onClick={() => window.print()}>
            <span className="sm:hidden">{t('printShort')}</span>
            <span className="hidden sm:inline">{t('print')}</span>
          </PrimaryButton>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pt-10 pb-16 sm:px-10 print:max-w-none print:p-0">
        <div className="print:hidden">
          <h1
            id={EDITOR_HEADING_ID}
            tabIndex={-1}
            className="text-3xl font-semibold tracking-tight focus:outline-none sm:text-4xl"
          >
            {t('heading')}
          </h1>
          <p className="mt-3 max-w-2xl text-ink-200">{t('intro', { fileName })}</p>
        </div>

        <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:items-start print:mt-0 print:block">
          <div className="min-w-0 space-y-8 print:hidden">
            <LanguagePicker
              language={draft.language}
              onChange={(language) =>
                dispatch({ type: 'language', language, names: headingNames(language) })
              }
            />

            <OrganizePanel reportId={reportId} draft={draft} dispatch={dispatch} />

            <TailorPanel draft={draft} dispatch={dispatch} />

            <EditorSuggestions
              suggestions={report.suggestions}
              draft={draft}
              dispatch={dispatch}
              onAdd={add}
            />

            <div>
              <label htmlFor={headerId} className={labelClasses}>
                {t('header.label')}
              </label>
              <textarea
                id={headerId}
                value={draft.header}
                rows={textareaRows(draft.header, 2, 6)}
                aria-describedby={headerHintId}
                onChange={(event) => dispatch({ type: 'header', text: event.target.value })}
                className={cn(fieldClasses, 'mt-2 min-h-20 max-h-[60vh] resize-y font-mono leading-relaxed field-sizing-content')}
              />
              <p id={headerHintId} className="mt-1 text-xs text-ink-400">
                {t('header.hint')}
              </p>
            </div>

            <PhotoField
              photo={draft.photo}
              onChange={(dataUrl) => dispatch({ type: 'photo', dataUrl })}
            />

            <section aria-labelledby="editor-sections-heading">
              <h2 id="editor-sections-heading" className="text-lg font-semibold">
                {t('sections.heading')}
              </h2>

              <div aria-live="polite" className="empty:hidden">
                {removed && (
                  <p className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-ink-700 bg-ink-900 px-4 py-2 text-sm">
                    {t('sections.removed', { heading: removed.section.heading })}
                    <SecondaryButton ref={undoRef} onClick={undoRemove}>
                      {t('sections.undo')}
                    </SecondaryButton>
                  </p>
                )}
              </div>

              {draft.sections.length === 0 ? (
                <p className="mt-3 text-sm text-ink-200">{t('sections.empty')}</p>
              ) : (
                <ul className="mt-3 space-y-4">
                  {draft.sections.map((section, index) => (
                    <SectionEditor
                      language={draft.language}
                      key={section.id}
                      section={section}
                      isFirst={index === 0}
                      isLast={index === draft.sections.length - 1}
                      dispatch={dispatch}
                      onRemove={() => remove(section)}
                    />
                  ))}
                </ul>
              )}

              <AddSection
                draft={draft}
                onAdd={add}
              />
            </section>
          </div>

          <section
            aria-labelledby="editor-preview-heading"
            className="min-w-0 lg:sticky lg:top-24 print:static"
          >
            <h2 id="editor-preview-heading" className="text-lg font-semibold print:hidden">
              {t('preview.heading')}
            </h2>
            {/* On wide screens the preview stays in view and scrolls on its own when the resume is long. */}
            <div
              tabIndex={0}
              aria-labelledby="editor-preview-heading"
              className="mt-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto lg:overscroll-contain print:mt-0 print:max-h-none print:overflow-visible"
            >
              <ResumePreview draft={draft} />
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}

type AddHandler = (kind: StandardKind) => void

/** Adds a standard section the resume does not have yet. */
function AddSection({ draft, onAdd }: { draft: ResumeDraft; onAdd: AddHandler }) {
  const { t } = useTranslation('editor')
  const selectId = useId()
  const missing = standardKinds.filter((kind) => !draft.sections.some((s) => s.kind === kind))
  const [choice, setChoice] = useState<StandardKind | ''>('')
  const selected = choice && missing.includes(choice) ? choice : missing[0]

  if (!selected) return <p className="mt-4 text-sm text-ink-400">{t('sections.allAdded')}</p>

  return (
    <div className="mt-4 flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1">
        <label htmlFor={selectId} className={labelClasses}>
          {t('sections.addLabel')}
        </label>
        <select
          id={selectId}
          value={selected}
          onChange={(event) => setChoice(event.target.value as StandardKind)}
          className={cn(fieldClasses, 'mt-2 min-h-11')}
        >
          {missing.map((kind) => (
            <option key={kind} value={kind}>
              {headingOptionLabel(kind, draft.language)}
            </option>
          ))}
        </select>
      </div>
      <SecondaryButton onClick={() => onAdd(selected)}>
        {t('sections.addButton')}
      </SecondaryButton>
    </div>
  )
}
