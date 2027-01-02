import { useId, type Dispatch, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { cn } from '../../utils/cn'
import { textareaRows } from '../../utils/textareaRows'
import { EntryList } from './EntryList'
import { fieldClasses, headingFieldId, textFieldId } from './fields'
import { GithubProjects } from './GithubProjects'
import { headingName, headingOptionLabel, type ResumeLanguage } from './language'
import { SkillsEditor } from './SkillsEditor'
import { splitEntries } from './splitEntries'
import { entryKinds, standardKinds, type DraftAction, type DraftEntry, type DraftSection, type StandardKind } from './draft'

const SOURCE = 'source'

type SectionEditorProps = {
  section: DraftSection
  /** Not open now: on the page out of sight, so that its AI requests go on. */
  hidden: boolean
  /** The entry that is open, if any: then only its fields are shown. */
  openEntryId?: string
  /** The resume's language: the standard headings to offer. */
  language: ResumeLanguage
  /** The GitHub profile in the contact details, or empty. */
  githubProfile: string
  isFirst: boolean
  isLast: boolean
  dispatch: Dispatch<DraftAction>
  onRemove: () => void
  /** A tool for this section, shown under its text. */
  children?: ReactNode
  /** A tool for one entry, shown under its fields. */
  entryTool?: (entry: DraftEntry) => ReactNode
}

/** Edits one section: its heading (a standard one or the PDF's), its text and its place. */
export function SectionEditor({
  section,
  hidden,
  openEntryId,
  language,
  githubProfile,
  isFirst,
  isLast,
  dispatch,
  onRemove,
  children,
  entryTool,
}: SectionEditorProps) {
  const { t } = useTranslation('editor')
  const textId = textFieldId(section.id)
  const warningId = useId()
  const hintId = useId()
  const headingId = headingFieldId(section.id)

  const { source } = section
  const value = source && !section.namedByKind ? SOURCE : section.kind

  return (
    <div className={cn(hidden && 'hidden')}>
      <div className={cn(openEntryId && 'hidden')}>
      <label htmlFor={headingId} className="block font-mono text-xs tracking-widest text-ink-400 uppercase">
        {t('sections.headingLabel')}
      </label>
      <select
        id={headingId}
        value={value}
        aria-describedby={section.standardHeading ? undefined : warningId}
        onChange={(event) => {
          const choice = event.target.value
          if (choice === SOURCE) dispatch({ type: 'restoreHeading', id: section.id })
          else {
            const kind = choice as StandardKind
            dispatch({ type: 'heading', id: section.id, kind, heading: headingName(kind, language) })
          }
        }}
        className={cn(fieldClasses, 'mt-2 min-h-11 font-medium')}
      >
        {source && <option value={SOURCE}>{t('sections.fromPdf', { heading: source.heading })}</option>}
        {/* A section added here keeps its kind even if it is not in the standard list. */}
        {!source && !(standardKinds as readonly string[]).includes(section.kind) && (
          <option value={section.kind}>{section.heading}</option>
        )}
        {standardKinds.map((kind) => (
          <option key={kind} value={kind}>
            {headingOptionLabel(kind, language)}
          </option>
        ))}
      </select>
      {!section.standardHeading && (
        <p id={warningId} className="mt-2 flex gap-2 text-sm text-ink-50">
          <span aria-hidden="true" className={severityStyle.warning.text}>
            {severityStyle.warning.icon}
          </span>
          {t('sections.unrecognized')}
        </p>
      )}
      </div>

      {section.entries ? (
        <EntryList
          sectionId={section.id}
          kind={section.kind}
          entries={section.entries}
          openId={openEntryId}
          dispatch={dispatch}
          entryTool={entryTool}
        />
      ) : section.kind === 'skills' ? (
        <SkillsEditor
          sectionId={section.id}
          body={section.body}
          onChange={(text) => dispatch({ type: 'body', id: section.id, text })}
        />
      ) : (
        <>
          {entryKinds.has(section.kind) && (
            <div className="mt-4">
              <SecondaryButton
                onClick={() =>
                  dispatch({ type: 'useEntries', id: section.id, entries: splitEntries(section.body) })
                }
              >
                {t('entries.split')}
              </SecondaryButton>
              <p className="mt-1 text-xs text-ink-400">{t('entries.splitHint')}</p>
            </div>
          )}
          <label
            htmlFor={textId}
            className="mt-4 block font-mono text-xs tracking-widest text-ink-400 uppercase"
          >
            {t('sections.textLabel')}
          </label>
          <textarea
            id={textId}
            value={section.body}
            rows={textareaRows(section.body)}
            aria-describedby={hintId}
            onChange={(event) => dispatch({ type: 'body', id: section.id, text: event.target.value })}
            className={cn(fieldClasses, 'mt-2 min-h-20 max-h-[60vh] resize-y font-mono leading-relaxed field-sizing-content')}
          />
          <p id={hintId} className="mt-1 text-xs text-ink-400">
            {t('sections.textHint')}
          </p>
        </>
      )}

      <div className={cn(openEntryId && 'hidden')}>
      {children}

      {section.kind === 'projects' && (
        <GithubProjects
          section={section}
          language={language}
          profile={githubProfile}
          dispatch={dispatch}
        />
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <SecondaryButton
          aria-label={t('sections.moveUp', { heading: section.heading })}
          disabled={isFirst}
          onClick={() => dispatch({ type: 'move', id: section.id, by: -1 })}
          className="w-11 px-0"
        >
          <span aria-hidden="true">↑</span>
        </SecondaryButton>
        <SecondaryButton
          aria-label={t('sections.moveDown', { heading: section.heading })}
          disabled={isLast}
          onClick={() => dispatch({ type: 'move', id: section.id, by: 1 })}
          className="w-11 px-0"
        >
          <span aria-hidden="true">↓</span>
        </SecondaryButton>
        <SecondaryButton
          aria-label={t('sections.remove', { heading: section.heading })}
          onClick={onRemove}
          className="ml-auto"
        >
          {t('sections.removeShort')}
        </SecondaryButton>
      </div>
      </div>
    </div>
  )
}
