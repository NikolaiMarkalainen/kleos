import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import { cn } from '../../utils/cn'
import { fieldClasses, labelClasses, textFieldId } from './fields'
import { SkillLine } from './SkillLine'
import { bodyFromRows, cleanName, rowsFromBody, rowText, type SkillRow } from './skillRows'

type SkillsEditorProps = {
  sectionId: string
  body: string
  onChange: (body: string) => void
}

/**
 * The skills as rows: named groups, whose name is bold on the resume, and plain lists. Each
 * row shows how it will look. The text stays the only thing saved; rows are read from it.
 */
export function SkillsEditor({ sectionId, body, onChange }: SkillsEditorProps) {
  const { t } = useTranslation('editor')
  const [state, setState] = useState(() => ({ body, rows: rowsFromBody(body) }))
  const nextId = useRef(1000)
  const added = useRef<string | null>(null)

  // Changed elsewhere (a skill added from a suggestion, an undo): read it again.
  if (state.body !== body) setState({ body, rows: rowsFromBody(body) })
  const { rows } = state

  useEffect(() => {
    if (!added.current) return
    document.getElementById(added.current)?.focus()
    added.current = null
  }, [rows])

  function change(next: SkillRow[]) {
    const text = bodyFromRows(next)
    setState({ body: text, rows: next })
    if (text !== body) onChange(text)
  }

  const fieldId = (row: SkillRow, field: 'name' | 'skills') =>
    // The first skills field is where "go to the text" lands.
    field === 'skills' && row === rows[0] ? textFieldId(sectionId) : `${sectionId}-skills-${row.id}-${field}`

  function update(row: SkillRow, values: Partial<SkillRow>) {
    change(rows.map((r) => (r === row ? { ...r, ...values } : r)))
  }

  function add(grouped: boolean) {
    const row: SkillRow = { id: nextId.current++, grouped, name: '', skills: '', mark: '' }
    added.current = `${sectionId}-skills-${row.id}-${grouped ? 'name' : 'skills'}`
    change([...rows, row])
  }

  function move(index: number, by: -1 | 1) {
    const next = [...rows]
    next.splice(index + by, 0, ...next.splice(index, 1))
    change(next)
  }

  /** "Tools: Git" typed or pasted in a plain list is a group, and every line its own row. */
  function readAgain(row: SkillRow) {
    const read = rowsFromBody(rowText(row))
    if (read.length === 1 && read[0].grouped === row.grouped) return
    const fresh = read.map((r) => ({ ...r, id: nextId.current++ }))
    change(rows.flatMap((r) => (r === row ? fresh : [r])))
  }

  return (
    <div className="mt-4">
      <p className="text-sm text-ink-200">{t('skills.intro')}</p>
      <ol className="mt-3 space-y-3">
        {rows.map((row, index) => {
          const number = index + 1
          const lines = rowText(row).split('\n').filter((line) => line.trim())
          return (
            <li key={row.id} className="rounded-md border border-ink-700 bg-ink-950 p-3">
              <fieldset aria-label={t('skills.rowLabel', { number })}>
                {row.grouped && (
                  <>
                    <label htmlFor={fieldId(row, 'name')} className={labelClasses}>
                      {t('skills.name')}
                    </label>
                    <input
                      id={fieldId(row, 'name')}
                      type="text"
                      value={row.name}
                      placeholder={t('skills.namePlaceholder')}
                      onChange={(event) => update(row, { name: cleanName(event.target.value) })}
                      className={cn(fieldClasses, 'mt-1 mb-3 min-h-11 font-bold')}
                    />
                  </>
                )}
                <label htmlFor={fieldId(row, 'skills')} className={labelClasses}>
                  {row.grouped ? t('skills.inGroup') : t('skills.list')}
                </label>
                <textarea
                  id={fieldId(row, 'skills')}
                  value={row.skills}
                  rows={1}
                  placeholder={t('skills.placeholder')}
                  onChange={(event) => update(row, { skills: event.target.value })}
                  onBlur={() => readAgain(row)}
                  className={cn(fieldClasses, 'mt-1 min-h-11 resize-y field-sizing-content')}
                />
                {lines.length > 0 && (
                  <p className="mt-2 text-xs break-words text-ink-200">
                    <span className="text-ink-400">{t('skills.looks')} </span>
                    {lines.map((line, i) => (
                      <span key={i} className={i > 0 ? 'block' : undefined}>
                        <SkillLine line={line} boldClassName="font-bold text-ink-50" />
                      </span>
                    ))}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <SecondaryButton
                    aria-label={t('skills.moveUp', { number })}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    className="w-11 px-0"
                  >
                    <span aria-hidden="true">↑</span>
                  </SecondaryButton>
                  <SecondaryButton
                    aria-label={t('skills.moveDown', { number })}
                    disabled={index === rows.length - 1}
                    onClick={() => move(index, 1)}
                    className="w-11 px-0"
                  >
                    <span aria-hidden="true">↓</span>
                  </SecondaryButton>
                  <SecondaryButton
                    aria-label={t('skills.remove', { number })}
                    onClick={() => {
                      const rest = rows.filter((r) => r !== row)
                      change(rest.length > 0 ? rest : rowsFromBody(''))
                    }}
                    className="ml-auto"
                  >
                    {t('sections.removeShort')}
                  </SecondaryButton>
                </div>
              </fieldset>
            </li>
          )
        })}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <SecondaryButton onClick={() => add(true)}>
          <span aria-hidden="true">+</span>
          {t('skills.addGroup')}
        </SecondaryButton>
        <SecondaryButton onClick={() => add(false)}>
          <span aria-hidden="true">+</span>
          {t('skills.addList')}
        </SecondaryButton>
      </div>
    </div>
  )
}
