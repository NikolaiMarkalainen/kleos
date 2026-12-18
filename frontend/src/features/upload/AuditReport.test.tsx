import { render, screen, within } from '@testing-library/react'
import type { CvSections, Section } from '../../types/cv'
import { AuditReport } from './AuditReport'

const box = { x0: 0, y0: 0, x1: 0, y1: 0 }

function section(kind: Section['kind'], heading: string, standardHeading = true): Section {
  return { kind, heading: { page: 1, text: heading, bbox: box }, standardHeading, blocks: [] }
}

function cv(overrides: Partial<CvSections> = {}): CvSections {
  return {
    rulesetVersion: 1,
    header: [{ lines: [{ page: 1, text: 'Jane Example', bbox: box }] }],
    sections: [section('experience', 'Experience'), section('skills', 'Skills')],
    suggestions: [],
    ...overrides,
  }
}

describe('AuditReport', () => {
  it('is a region named after the report and the file', () => {
    render(<AuditReport fileName="resume.pdf" result={cv()} />)
    expect(screen.getByRole('region', { name: 'Your report resume.pdf' })).toBeInTheDocument()
  })

  it('lists the findings most serious first, each with a severity label in words', () => {
    render(
      <AuditReport
        fileName="resume.pdf"
        result={cv({
          sections: [section('skills', 'Skills'), section('other', 'MY JOURNEY', false)],
          suggestions: [
            { type: 'add_section', kind: 'summary' },
            { type: 'add_section', kind: 'experience' },
            { type: 'rename_heading', heading: 'MY JOURNEY', page: 2 },
          ],
        })}
      />,
    )

    const findingList = screen.getByRole('heading', { name: 'Findings' }).nextElementSibling
    const items = within(findingList as HTMLElement).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^▲CriticalNo Experience section/),
      expect.stringMatching(/^◆Warning“MY JOURNEY” may not be read as a section.*page 2$/),
      expect.stringMatching(/^○SuggestionNo Summary section/),
    ])
    expect(screen.getByText('3 findings:')).toBeInTheDocument()
    expect(screen.getByText('1 critical')).toBeInTheDocument()
    expect(screen.getByText('1 warning')).toBeInTheDocument()
    expect(screen.getByText('1 suggestion')).toBeInTheDocument()
  })

  it('shows the sections it found and marks headings an ATS may skip', () => {
    render(
      <AuditReport
        fileName="resume.pdf"
        result={cv({
          sections: [section('experience', 'Work experience'), section('other', 'MY JOURNEY', false)],
        })}
      />,
    )
    expect(screen.getByText('Work experience').parentElement).toHaveTextContent(
      'Work experiencerecognized',
    )
    expect(screen.getByText('MY JOURNEY').parentElement).toHaveTextContent(
      'MY JOURNEYmay be skipped',
    )
  })

  it('says so when nothing needs fixing', () => {
    render(<AuditReport fileName="resume.pdf" result={cv()} />)
    expect(screen.getByText('No problems found with your sections.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Findings' })).not.toBeInTheDocument()
  })

  it('warns about a PDF without text instead of listing every section as missing', () => {
    render(
      <AuditReport
        fileName="scan.pdf"
        result={cv({
          header: [],
          sections: [],
          suggestions: [{ type: 'add_section', kind: 'experience' }],
        })}
      />,
    )
    expect(screen.getByText(/couldn't find any text in this PDF/)).toBeInTheDocument()
    expect(screen.queryByText('No Experience section')).not.toBeInTheDocument()
  })
})
