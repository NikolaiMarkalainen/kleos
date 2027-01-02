import { useCallback, useEffect, useId, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { CvSections } from '../../types/cv'
import { cn } from '../../utils/cn'
import { documentTitle, printAs } from '../../utils/printAs'
import { textareaRows } from '../../utils/textareaRows'
import { AdditionsPanel } from './AdditionsPanel'
import { DescriptionWriter } from './DescriptionWriter'
import {
  draftFromSections,
  isEntryFindingResolved,
  isSuggestionResolved,
  standardKinds,
  type DraftSection,
  type ResumeDraft,
  type StandardKind,
} from './draft'
import { EditorHeader } from './EditorHeader'
import { EditorSuggestions } from './EditorSuggestions'
import { editorReducer } from './review'
import {
  EDITOR_HEADING_ID,
  fieldClasses,
  firstFieldId,
  HEADER_FIELD_ID,
  jumpTo,
  labelClasses,
  PART_HEADING_ID,
  REVIEW_HEADING_ID,
} from './fields'
import { githubProfile } from './github'
import { HeaderChecks } from './HeaderChecks'
import { OrganizePanel } from './OrganizePanel'
import { PhotoField } from './PhotoField'
import { detectLanguage, headingName, headingOptionLabel, type ResumeLanguage } from './language'
import { LetterPanel } from './LetterPanel'
import { LetterSheet } from './LetterSheet'
import { PartsNav } from './PartsNav'
import { existingPart, GoToContext, placeOf, type GoTo, type Part, type Place } from './places'
import { PreviewPanel } from './PreviewPanel'
import { ProfileWriter } from './ProfileWriter'
import { loadDraft, saveDraft } from './savedDraft'
import { SectionEditor } from './SectionEditor'
import { TailorPanel } from './TailorPanel'
import { TrendsPanel } from './TrendsPanel'
import { useOrganize } from './useOrganize'
import { VersionsPanel } from './VersionsPanel'

type EditorScreenProps = {
  /** Which upload this is; a saved draft is only restored for the same one. */
  reportId: string
  fileName: string
  report: CvSections
  onBack: () => void
  /** To the top of the home page; like `onBack` when left out. */
  onHome?: () => void
  /** A job ad to start tailoring to as soon as the editor opens. */
  tailorTo?: string
  /** Tailoring to `tailorTo` has started, so it must not start again. */
  onTailorStarted?: () => void
}

type PrintedLetter = { language: ResumeLanguage; date: Date }

type Removed = { section: DraftSection; index: number }

/**
 * Edit the uploaded resume on the page itself: click a part of it, and its fields open beside
 * it. Tailoring, cover letters and the copy in the other language have tabs of their own.
 *
 * Everything stays on the page out of sight while something else is open, so AI requests and
 * half-written wishes survive looking elsewhere.
 */
export function EditorScreen({
  reportId,
  fileName,
  report,
  onBack,
  onHome = onBack,
  tailorTo,
  onTailorStarted,
}: EditorScreenProps) {
  const { t } = useTranslation('editor')
  const [draft, dispatch] = useReducer(
    editorReducer,
    report,
    (cv) => {
      const initial = loadDraft(reportId) ?? draftFromSections(cv, detectLanguage(cv))
      return tailorTo === undefined ? initial : { ...initial, jobAd: tailorTo }
    },
  )
  const [removed, setRemoved] = useState<Removed | null>(null)
  /** The cover letter that is being printed instead of the resume. */
  const [printedLetter, setPrintedLetter] = useState<PrintedLetter | null>(null)
  const [place, setPlace] = useState<Place>({
    tab: tailorTo === undefined ? 'edit' : 'tailor',
    part: null,
  })
  const undoRef = useRef<HTMLButtonElement>(null)
  const headerId = HEADER_FIELD_ID
  const headerHintId = useId()

  useEffect(() => {
    if (removed) undoRef.current?.focus()
  }, [removed])

  useEffect(() => {
    saveDraft(reportId, draft)
  }, [reportId, draft])

  /** The field to go to once the place it is in is open. */
  const pending = useRef<{ id: string; text?: string } | null>(null)
  const latestDraft = useRef(draft)
  // Before any effect runs: a list that just got a new entry asks to open it from its effect.
  useLayoutEffect(() => {
    latestDraft.current = draft
  }, [draft])
  useEffect(() => {
    if (!pending.current) return
    const { id, text } = pending.current
    pending.current = null
    jumpTo(id, text)
  }, [place])

  const goTo = useCallback<GoTo>((id, text) => {
    const target = placeOf(latestDraft.current, id)
    pending.current = { id, text }
    setPlace((now) => target ?? { ...now })
  }, [])

  const part = existingPart(draft, place.part)
  const openSection =
    part?.type === 'section' ? draft.sections.find((s) => s.id === part.sectionId) : undefined
  const openEntryId = part?.type === 'section' ? part.entryId : undefined
  const openEntry = openSection?.entries?.find((e) => e.id === openEntryId)

  function openPart(next: Part | null) {
    // A suggested section that isn't in the resume yet: decide on it first.
    if (next && !existingPart(draft, next)) return goTo(REVIEW_HEADING_ID)
    if (next) pending.current = { id: PART_HEADING_ID }
    setPlace({ tab: 'edit', part: next })
  }

  function closePart() {
    pending.current = { id: EDITOR_HEADING_ID }
    setPlace({ tab: 'edit', part: null })
  }

  /** The section just added, to open once it is in the draft. */
  const added = useRef<StandardKind | null>(null)
  useEffect(() => {
    const section = added.current && draft.sections.find((s) => s.kind === added.current)
    if (!section) return
    added.current = null
    goTo(firstFieldId(section))
  }, [draft.sections, goTo])

  function add(kind: StandardKind) {
    added.current = kind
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
  // Shared: both the organize and the tailor panel can start sorting, but only one at a time.
  const organizer = useOrganize(draft, dispatch)
  const cancelOrganize = organizer.cancel
  useEffect(() => cancelOrganize, [versionKey, cancelOrganize])
  const sortingToTailor =
    organizer.state.status === 'working' && organizer.startedBy === 'tailor'
  const letterResume =
    draft.otherVersion && draft.otherVersion.language === printedLetter?.language
      ? draft.otherVersion
      : draft

  // The report is about the original's wording, not its translation.
  const openFindings = draft.translation
    ? 0
    : report.suggestions.filter((s) => !isSuggestionResolved(draft, s)).length +
      (draft.entryFindings ?? []).filter((f) => !isEntryFindingResolved(draft, f)).length
  const editing = place.tab === 'edit'
  /** Below `lg` there is one column: an open part takes the place of the resume. */
  const behindPart = editing && part !== null && 'max-lg:not-print:hidden'
  const columnClasses =
    'min-w-0 px-4 py-5 sm:px-6 lg:overflow-y-auto lg:overscroll-contain print:hidden'

  return (
    <GoToContext value={goTo}>
      <div className="flex min-h-screen flex-col bg-ink-950 text-ink-50 lg:h-dvh lg:min-h-0 lg:overflow-hidden print:block print:h-auto print:min-h-0 print:overflow-visible print:bg-white">
        <EditorHeader
          draft={draft}
          dispatch={dispatch}
          tab={place.tab}
          onTab={(tab) => setPlace({ tab, part: null })}
          onHome={onHome}
          onBack={onBack}
          onPrint={() => printAs(documentTitle(personName, 'CV', draft.language))}
        />

        {printedLetter && draft.letters && (
          <LetterSheet
            letter={draft.letters[printedLetter.language]}
            language={printedLetter.language}
            date={printedLetter.date}
            resume={letterResume}
          />
        )}

        <main
          className={cn(
            'relative grid flex-1 content-start lg:min-h-0 lg:content-stretch lg:overflow-hidden print:overflow-visible',
            editing
              ? 'lg:grid-cols-[12rem_minmax(0,1fr)_22rem] xl:grid-cols-[14rem_minmax(0,1fr)_26rem]'
              : 'lg:grid-cols-2',
            printedLetter ? 'print:hidden' : 'print:block',
          )}
        >
          <h1 id={EDITOR_HEADING_ID} tabIndex={-1} className="sr-only print:hidden">
            {t('heading')}
          </h1>

          <div
            className={cn(
              columnClasses,
              'lg:border-r lg:border-ink-800 lg:px-3',
              !editing && 'hidden',
              behindPart,
            )}
          >
            <PartsNav draft={draft} part={part} onOpen={openPart} open={openFindings} />
            <AddSection draft={draft} onAdd={add} />
          </div>

          <div className={cn(columnClasses, 'space-y-6', place.tab !== 'tailor' && 'hidden')}>
            <TailorPanel
              key={`tailor-${versionKey}`}
              reportId={reportId}
              draft={draft}
              dispatch={dispatch}
              organizer={organizer}
              autoStart={tailorTo !== undefined}
              onAutoStarted={onTailorStarted}
            />
            <TrendsPanel key={`trends-${versionKey}`} draft={draft} dispatch={dispatch} />
          </div>

          <div className={cn(columnClasses, place.tab !== 'letter' && 'hidden')}>
            <LetterPanel draft={draft} dispatch={dispatch} onPrint={printLetter} />
          </div>

          <div className={cn(columnClasses, place.tab !== 'copy' && 'hidden')}>
            {/* Switching versions stops a translation of the other one. */}
            <VersionsPanel key={`versions-${versionKey}`} draft={draft} dispatch={dispatch} />
          </div>

          <PreviewPanel
            key={`preview-${versionKey}`}
            suggestions={report.suggestions}
            draft={draft}
            dispatch={dispatch}
            selected={editing ? part : null}
            onSelect={openPart}
            onAdd={add}
            className={cn(behindPart)}
          />

          <div
            className={cn(columnClasses, 'lg:border-l lg:border-ink-800', !editing && 'hidden')}
          >
            {part && (
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {openEntry && openSection && (
                    <button
                      type="button"
                      onClick={() => openPart({ type: 'section', sectionId: openSection.id })}
                      className="min-h-11 text-left text-sm text-ink-200 underline underline-offset-4 hover:text-ink-50 focus-visible:outline-2 focus-visible:outline-signal"
                    >
                      <span aria-hidden="true">← </span>
                      {t('parts.backTo', { heading: openSection.heading })}
                    </button>
                  )}
                  <h2
                    id={PART_HEADING_ID}
                    tabIndex={-1}
                    className="text-lg font-semibold break-words focus:outline-none"
                  >
                    {openEntry
                      ? openEntry.title.trim() || t('entries.untitled')
                      : (openSection?.heading ?? t('header.label'))}
                  </h2>
                </div>
                <SecondaryButton onClick={closePart}>{t('parts.done')}</SecondaryButton>
              </div>
            )}

            <div className={cn('space-y-6', part && 'hidden')}>
              <div>
                <h2 className="text-lg font-semibold">{t('parts.hint')}</h2>
                <p className="mt-1 text-sm text-ink-200">{t('intro', { fileName })}</p>
              </div>
              <AdditionsPanel
                suggestions={report.suggestions}
                draft={draft}
                dispatch={dispatch}
                onAdd={add}
              />
              {/* The PDF is in the original language, so only that version is sorted from it.
                  While tailoring sorts it, the tailor panel shows the progress. */}
              {!draft.translation && !sortingToTailor && (
                <OrganizePanel
                  reportId={reportId}
                  draft={draft}
                  dispatch={dispatch}
                  organizer={organizer}
                />
              )}
              {!draft.translation && (
                <EditorSuggestions
                  suggestions={report.suggestions}
                  draft={draft}
                  dispatch={dispatch}
                  onAdd={add}
                />
              )}
            </div>

            <div className={cn('space-y-6', part?.type !== 'header' && 'hidden')}>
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
                  className={cn(
                    fieldClasses,
                    'mt-2 max-h-[60vh] min-h-20 resize-y font-mono leading-relaxed field-sizing-content',
                  )}
                />
                <p id={headerHintId} className="mt-1 text-xs text-ink-400">
                  {t('header.hint')}
                </p>
                <HeaderChecks
                  header={draft.header}
                  headline={draft.headline}
                  language={draft.language}
                  onChange={(text) => dispatch({ type: 'header', text })}
                />
              </div>
              <PhotoField
                photo={draft.photo}
                onChange={(dataUrl) => dispatch({ type: 'photo', dataUrl })}
              />
            </div>

            {draft.sections.map((section, index) => (
              <SectionEditor
                key={section.id}
                section={section}
                hidden={section !== openSection}
                openEntryId={section === openSection ? openEntryId : undefined}
                language={draft.language}
                githubProfile={githubProfile(draft.header)}
                isFirst={index === 0}
                isLast={index === draft.sections.length - 1}
                dispatch={dispatch}
                onRemove={() => remove(section)}
                entryTool={
                  section.kind === 'experience' || section.kind === 'projects'
                    ? (entry) => (
                        <DescriptionWriter
                          draft={draft}
                          sectionId={section.id}
                          entry={entry}
                          dispatch={dispatch}
                        />
                      )
                    : undefined
                }
              >
                {section.kind === 'summary' && !section.entries && (
                  <ProfileWriter draft={draft} section={section} dispatch={dispatch} />
                )}
              </SectionEditor>
            ))}
          </div>
        </main>

        <div aria-live="polite" className="print:hidden">
          {removed && (
            <p className="fixed inset-x-4 bottom-4 z-20 mx-auto flex w-fit max-w-full flex-wrap items-center gap-3 rounded-md border border-ink-400 bg-ink-800 px-4 py-2 text-sm shadow-lg">
              {t('sections.removed', { heading: removed.section.heading })}
              <SecondaryButton ref={undoRef} onClick={undoRemove}>
                {t('sections.undo')}
              </SecondaryButton>
              <SecondaryButton onClick={() => setRemoved(null)}>{t('sections.dismiss')}</SecondaryButton>
            </p>
          )}
        </div>
      </div>
    </GoToContext>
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
    <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-ink-800 pt-4 lg:flex-col lg:items-stretch">
      <div className="min-w-0 max-lg:flex-1">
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
