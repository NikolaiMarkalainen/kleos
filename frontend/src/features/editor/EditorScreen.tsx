import { useEffect, useId, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Logo } from '../../components/Logo'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { CvSections } from '../../types/cv'
import { cn } from '../../utils/cn'
import { documentTitle, printAs } from '../../utils/printAs'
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
import { detectLanguage, headingName, headingOptionLabel, type ResumeLanguage } from './language'
import { LetterPanel } from './LetterPanel'
import { LetterSheet } from './LetterSheet'
import { PreviewPanel } from './PreviewPanel'
import { loadDraft, saveDraft } from './savedDraft'
import { SectionEditor } from './SectionEditor'
import { TailorPanel } from './TailorPanel'
import { TrendsPanel } from './TrendsPanel'
import { VersionsPanel } from './VersionsPanel'

type EditorScreenProps = {
  /** Which upload this is; a saved draft is only restored for the same one. */
  reportId: string
  fileName: string
  report: CvSections
  onBack: () => void
}

type PrintedLetter = { language: ResumeLanguage; date: Date }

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
  /** The cover letter that is being printed instead of the resume. */
  const [printedLetter, setPrintedLetter] = useState<PrintedLetter | null>(null)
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

  const personName = draft.header.split('\n')[0]

  function printLetter(language: ResumeLanguage) {
    // The letter must be on the page before the print dialog opens.
    flushSync(() => setPrintedLetter({ language, date: new Date() }))
    printAs(documentTitle(personName, t('letter.fileName'), language), () => setPrintedLetter(null))
  }

  // A running AI request belongs to one version: switching starts these panels afresh.
  const versionKey = draft.otherVersion ? draft.language : 'only'
  const letterResume =
    draft.otherVersion && draft.otherVersion.language === printedLetter?.language
      ? draft.otherVersion
      : draft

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
          <PrimaryButton size="sm" onClick={() => printAs(documentTitle(personName, 'CV', draft.language))}>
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

        {printedLetter && draft.letters && (
          <LetterSheet
            letter={draft.letters[printedLetter.language]}
            language={printedLetter.language}
            date={printedLetter.date}
            resume={letterResume}
          />
        )}

        <div
          className={cn(
            'mt-8 grid gap-10 lg:grid-cols-2 lg:items-start print:mt-0',
            printedLetter ? 'print:hidden' : 'print:block',
          )}
        >
          <div className="min-w-0 space-y-8 print:hidden">
            <VersionsPanel draft={draft} dispatch={dispatch} />

            {/* The PDF is in the original language, so only that version is sorted from it. */}
            {!draft.translation && (
              <OrganizePanel reportId={reportId} draft={draft} dispatch={dispatch} />
            )}

            <TailorPanel key={`tailor-${versionKey}`} draft={draft} dispatch={dispatch} />

            <LetterPanel draft={draft} dispatch={dispatch} onPrint={printLetter} />

            <TrendsPanel key={`trends-${versionKey}`} draft={draft} dispatch={dispatch} />

            {/* The report is about the original's wording. */}
            {!draft.translation && (
              <EditorSuggestions
                suggestions={report.suggestions}
                draft={draft}
                dispatch={dispatch}
                onAdd={add}
              />
            )}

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

          <PreviewPanel key={`preview-${versionKey}`} draft={draft} dispatch={dispatch} />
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
