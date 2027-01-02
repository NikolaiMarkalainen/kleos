/** One line of the skills section, as the editor shows it. */
export type SkillRow = {
  id: number
  /** A named group: the name is bold on the resume. Otherwise a plain list. */
  grouped: boolean
  name: string
  skills: string
  /** The bullet mark the line had, kept as it was. */
  mark: string
}

const LINE = /^(\s*(?:[•\-–—*▪●◦·]\s+)?)(?:([^:,()]{1,40}):(?:\s+|$))?(.*)$/

/** The rows of a skills text; one empty list when there is nothing yet. */
export function rowsFromBody(body: string): SkillRow[] {
  const lines: string[] = []
  for (const line of body.split('\n').filter((l) => l.trim())) {
    // A line that ends in a comma goes on: the page was too narrow for it.
    if (lines.at(-1)?.trimEnd().endsWith(',')) lines.push(`${lines.pop()?.trimEnd()} ${line.trim()}`)
    else lines.push(line)
  }
  return (lines.length > 0 ? lines : ['']).map((line, id) => {
    const [, mark = '', name, skills = ''] = LINE.exec(line) ?? []
    return { id, mark, grouped: name !== undefined, name: name?.trim() ?? '', skills: skills.trim() }
  })
}

/** What a row is on the resume: "Frontend: React, Redux", or just the skills. */
export function rowText({ mark, grouped, name, skills }: SkillRow) {
  const label = grouped && name.trim() ? `${name.trim()}:` : ''
  const text = [label, skills.trim()].filter(Boolean).join(' ')
  return text && mark + text
}

export const bodyFromRows = (rows: readonly SkillRow[]) => rows.map(rowText).filter(Boolean).join('\n')

/** A group name without the characters that would end it: ":", "," and brackets. */
export const cleanName = (name: string) => name.replace(/[:,()\n]/g, '').slice(0, 40)
