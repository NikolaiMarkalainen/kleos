import { countBySeverity, severityOf, toFindings } from './findings'

describe('severityOf', () => {
  it('ranks missing sections by how much an ATS relies on them', () => {
    expect(severityOf({ type: 'add_section', kind: 'experience' })).toBe('critical')
    expect(severityOf({ type: 'add_section', kind: 'education' })).toBe('warning')
    expect(severityOf({ type: 'add_section', kind: 'skills' })).toBe('warning')
    expect(severityOf({ type: 'add_section', kind: 'summary' })).toBe('suggestion')
  })

  it('treats an unrecognized heading as a warning', () => {
    expect(severityOf({ type: 'rename_heading', heading: 'MY JOURNEY', page: 1 })).toBe('warning')
  })
})

describe('toFindings', () => {
  it('lists the most serious first and keeps the server order otherwise', () => {
    const findings = toFindings([
      { type: 'add_section', kind: 'summary' },
      { type: 'add_section', kind: 'education' },
      { type: 'rename_heading', heading: 'MY JOURNEY', page: 2 },
      { type: 'add_section', kind: 'experience' },
    ])
    expect(findings.map((f) => f.severity)).toEqual(['critical', 'warning', 'warning', 'suggestion'])
    expect(findings[1].suggestion).toEqual({ type: 'add_section', kind: 'education' })
    expect(findings[2].suggestion.type).toBe('rename_heading')
  })

  it('returns nothing for no suggestions', () => {
    expect(toFindings([])).toEqual([])
  })
})

describe('countBySeverity', () => {
  it('counts each severity, including zeros', () => {
    const findings = toFindings([
      { type: 'add_section', kind: 'summary' },
      { type: 'add_section', kind: 'skills' },
      { type: 'add_section', kind: 'education' },
    ])
    expect(countBySeverity(findings)).toEqual({ critical: 0, warning: 2, suggestion: 1 })
  })
})
