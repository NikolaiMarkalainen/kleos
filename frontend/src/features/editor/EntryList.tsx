import { useEffect, useId, useRef, type Dispatch, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { SectionKind } from '../../types/cv'
import { cn } from '../../utils/cn'
import type { DraftAction, DraftEntry, EntryField } from './draft'
import { entryFieldId, fieldClasses, labelClasses } from './fields'
import { useGoTo } from './places'

type FieldNames = 'experience' | 'education' | 'projects' | 'certifications' | 'default'

function fieldNamesFor(kind: SectionKind): FieldNames {
  return kind === 'experience' ||
    kind === 'education' ||
    kind === 'projects' ||
    kind === 'certifications'
    ? kind
    : 'default'
}

type EntryListProps = {
  sectionId: string
  kind: SectionKind
  entries: DraftEntry[]
  /** The entry whose fields are shown; the list of entries when there is none. */
  openId?: string
  dispatch: Dispatch<DraftAction>
  /** A tool for one entry, shown under its fields. */
  entryTool?: (entry: DraftEntry) => ReactNode
}

/**
 * A section's entries: a list to choose from, then the chosen one's fields, dates first. The
 * others stay on the page out of sight, so an AI request in one goes on meanwhile.
 */
export function EntryList({ sectionId, kind, entries, openId, dispatch, entryTool }: EntryListProps) {
  const { t } = useTranslation('editor')
  const goTo = useGoTo()
  const names = fieldNamesFor(kind)

  /** Set when an entry was just added here, to go to its first field. */
  const added = useRef(false)
  useEffect(() => {
    const last = entries.at(-1)
    if (!added.current || !last) return
    added.current = false
    goTo(entryFieldId(last.id, 'start'))
  }, [entries, goTo])

  return (
    <div className="mt-4">
      <ul className={cn('mb-3 space-y-2', openId && 'hidden')}>
        {entries.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              onClick={() => goTo(entryFieldId(entry.id, 'start'))}
              className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 rounded-md border border-ink-700 bg-ink-950 px-3 py-2 text-left text-sm transition-colors hover:border-ink-400 focus-visible:outline-2 focus-visible:outline-signal motion-reduce:transition-none"
            >
              <span className="min-w-0 font-medium break-words text-ink-50">
                <span className="sr-only">{t('entries.open')}</span>{' '}
                {entry.title.trim() || t('entries.untitled')}
              </span>
              <span className="text-xs text-ink-400">
                {[entry.start.trim(), entry.end.trim()].filter(Boolean).join(' – ')}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <ol>
        {entries.map((entry, index) => (
          <EntryFields
            key={entry.id}
            hidden={entry.id !== openId}
            tool={entryTool?.(entry)}
            entry={entry}
            number={index + 1}
            names={names}
            isFirst={index === 0}
            isLast={index === entries.length - 1}
            onChange={(field, value) =>
              dispatch({ type: 'entry', sectionId, entryId: entry.id, field, value })
            }
            onMove={(by) => dispatch({ type: 'moveEntry', sectionId, entryId: entry.id, by })}
            onRemove={() => dispatch({ type: 'removeEntry', sectionId, entryId: entry.id })}
          />
        ))}
      </ol>
      <SecondaryButton
        className={cn(openId && 'hidden')}
        onClick={() => {
          added.current = true
          dispatch({ type: 'addEntry', sectionId })
        }}
      >
        <span aria-hidden="true">+</span>
        {t(`entries.add.${names}`)}
      </SecondaryButton>
    </div>
  )
}

type EntryFieldsProps = {
  hidden: boolean
  tool?: ReactNode
  entry: DraftEntry
  number: number
  names: FieldNames
  isFirst: boolean
  isLast: boolean
  onChange: (field: EntryField, value: string) => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
}

function EntryFields({
  hidden,
  tool,
  entry,
  number,
  names,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: EntryFieldsProps) {
  const { t } = useTranslation('editor')
  const legendId = useId()
  const datesHintId = useId()
  const bulletsHintId = useId()

  function input(field: EntryField, label: string, describedBy?: string) {
    const id = entryFieldId(entry.id, field)
    return (
      <div className="min-w-0">
        <label htmlFor={id} className={labelClasses}>
          {label}
        </label>
        <input
          id={id}
          type="text"
          value={entry[field]}
          aria-describedby={describedBy}
          onChange={(event) => onChange(field, event.target.value)}
          className={cn(fieldClasses, 'mt-1 min-h-11')}
        />
      </div>
    )
  }

  const bulletsId = entryFieldId(entry.id, 'bullets')

  return (
    <li className={cn(hidden && 'hidden')}>
      <fieldset aria-labelledby={legendId}>
        <p id={legendId} className="sr-only">
          {t('entries.entryLabel', { number, title: entry.title || t('entries.untitled') })}
        </p>
        <div className="grid grid-cols-2 gap-3">
          {input('start', t('entries.start'), datesHintId)}
          {input('end', t('entries.end'), datesHintId)}
        </div>
        <p id={datesHintId} className="mt-1 text-xs text-ink-400">
          {t('entries.datesHint')}
        </p>
        <div className="mt-3">{input('title', t(`entries.fields.${names}.title`))}</div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {input('organization', t(`entries.fields.${names}.organization`))}
          {input('location', t('entries.location'))}
        </div>
        <label htmlFor={bulletsId} className={cn(labelClasses, 'mt-3')}>
          {t(`entries.bullets.${names}`)}
        </label>
        <textarea
          id={bulletsId}
          value={entry.bullets}
          rows={Math.max(2, entry.bullets.split('\n').length + 1)}
          aria-describedby={bulletsHintId}
          onChange={(event) => onChange('bullets', event.target.value)}
          className={cn(
            fieldClasses,
            'mt-1 max-h-[50vh] min-h-16 resize-y leading-relaxed field-sizing-content',
          )}
        />
        <p id={bulletsHintId} className="mt-1 text-xs text-ink-400">
          {t('entries.bulletsHint')}
        </p>
        {tool}
        <div className="mt-4 flex flex-wrap gap-2">
          <SecondaryButton
            aria-label={t('entries.moveUp', { number })}
            disabled={isFirst}
            onClick={() => onMove(-1)}
            className="w-11 px-0"
          >
            <span aria-hidden="true">↑</span>
          </SecondaryButton>
          <SecondaryButton
            aria-label={t('entries.moveDown', { number })}
            disabled={isLast}
            onClick={() => onMove(1)}
            className="w-11 px-0"
          >
            <span aria-hidden="true">↓</span>
          </SecondaryButton>
          <SecondaryButton
            aria-label={t('entries.remove', { number })}
            onClick={onRemove}
            className="ml-auto"
          >
            {t('sections.removeShort')}
          </SecondaryButton>
        </div>
      </fieldset>
    </li>
  )
}
