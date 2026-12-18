import { useId, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { SectionKind } from '../../types/cv'
import { cn } from '../../utils/cn'
import type { DraftAction, DraftEntry, EntryField } from './draft'
import { entryFieldId, fieldClasses } from './fields'

const labelClasses = 'block font-mono text-xs tracking-widest text-ink-400 uppercase'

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
  dispatch: Dispatch<DraftAction>
}

/** A section's entries as fields: title, organization, location, dates and highlights. */
export function EntryList({ sectionId, kind, entries, dispatch }: EntryListProps) {
  const { t } = useTranslation('editor')

  return (
    <div className="mt-4">
      <ol className="space-y-3">
        {entries.map((entry, index) => (
          <EntryFields
            key={entry.id}
            entry={entry}
            number={index + 1}
            names={fieldNamesFor(kind)}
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
      <SecondaryButton className="mt-3" onClick={() => dispatch({ type: 'addEntry', sectionId })}>
        <span aria-hidden="true">+</span>
        {t('entries.add')}
      </SecondaryButton>
    </div>
  )
}

type EntryFieldsProps = {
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
    <li className="rounded-md border border-ink-700 bg-ink-950 p-3">
      <fieldset aria-labelledby={legendId}>
        <p id={legendId} className="text-sm font-medium text-ink-50">
          {t('entries.entryLabel', { number, title: entry.title || t('entries.untitled') })}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {input('title', t(`entries.fields.${names}.title`))}
          {input('organization', t(`entries.fields.${names}.organization`))}
          {input('location', t('entries.location'))}
          <div className="grid grid-cols-2 gap-3">
            {input('start', t('entries.start'), datesHintId)}
            {input('end', t('entries.end'), datesHintId)}
          </div>
        </div>
        <p id={datesHintId} className="mt-1 text-xs text-ink-400">
          {t('entries.datesHint')}
        </p>
        <label htmlFor={bulletsId} className={cn(labelClasses, 'mt-3')}>
          {t('entries.bullets')}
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
        <div className="mt-3 flex flex-wrap gap-2">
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
