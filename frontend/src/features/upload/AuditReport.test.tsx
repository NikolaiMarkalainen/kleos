import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section, suggest } from '../../test/cvFixtures'
import { AuditReport } from './AuditReport'

const cv = cvSections

describe('AuditReport', () => {
  it('is a region named after the report and the file', () => {
    render(<AuditReport fileName="resume.pdf" result={cv()} />)
    expect(screen.getByRole('region', { name: 'Your report resume.pdf' })).toBeInTheDocument()
  })

  it("shows the backend's findings in its order, with severity, why and how to fix", () => {
    render(
      <AuditReport
        fileName="resume.pdf"
        result={cv({
          sections: [section('skills', 'Skills'), section('other', 'MY JOURNEY', [], false)],
          suggestions: [
            suggest.addSection('education', 'critical'),
            suggest.addContact('location'),
            suggest.rename('MY JOURNEY', 2),
            suggest.remove('Date of birth: 1 Jan 1990', 1, 'suggestion'),
          ],
        })}
      />,
    )

    const findingList = screen.getByRole('heading', { name: 'Findings' }).nextElementSibling
    const items = within(findingList as HTMLElement).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^▲CriticalAdd a education section/),
      expect.stringMatching(/^◆WarningAdd your location/),
      expect.stringMatching(/^◆WarningRename “MY JOURNEY”.*page 2$/),
      expect.stringMatching(/^○SuggestionLeave out your date of birth/),
    ])
    expect(items[0]).toHaveTextContent('Why: Add a education section.')
    expect(items[0]).toHaveTextContent('How to fix: Fix: Add a education section.')
    expect(items[1]).not.toHaveTextContent('page')
    expect(items[3]).toHaveTextContent('Date of birth: 1 Jan 1990')
    expect(items[3]).toHaveTextContent('page 1')

    expect(screen.getByText('4 findings:')).toBeInTheDocument()
    expect(screen.getByText('1 critical')).toBeInTheDocument()
    expect(screen.getByText('2 warnings')).toBeInTheDocument()
    expect(screen.getByText('1 suggestion')).toBeInTheDocument()
  })

  it('shows the sections it found and marks headings an ATS may skip', () => {
    render(
      <AuditReport
        fileName="resume.pdf"
        result={cv({
          sections: [
            section('experience', 'Work experience'),
            section('other', 'MY JOURNEY', [], false),
          ],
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

  it('lists optional sections and details it could have, from the checklist', () => {
    render(
      <AuditReport
        fileName="resume.pdf"
        result={cv({
          checklist: {
            sections: [
              { kind: 'experience', importance: 'required', present: true },
              { kind: 'projects', importance: 'optional', present: false },
              { kind: 'awards', importance: 'optional', present: true },
              { kind: 'contact', importance: 'optional', present: false },
            ],
            contactFields: [
              { field: 'email', importance: 'required', present: true, page: 1 },
              { field: 'website', importance: 'optional', present: false, page: null },
            ],
          },
        })}
      />,
    )
    expect(screen.getByText('You could also add:').parentElement).toHaveTextContent(
      'You could also add: Projects, Website',
    )
  })

  it('says so when nothing needs fixing', () => {
    render(<AuditReport fileName="resume.pdf" result={cv()} />)
    expect(screen.getByText('No problems found with your sections.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Findings' })).not.toBeInTheDocument()
    expect(screen.queryByText('You could also add:')).not.toBeInTheDocument()
  })

  it('warns about a PDF without text instead of listing every section as missing', () => {
    render(
      <AuditReport
        fileName="scan.pdf"
        result={cv({
          header: [],
          sections: [],
          suggestions: [suggest.addSection('experience', 'critical')],
        })}
      />,
    )
    expect(screen.getByText(/couldn't find any text in this PDF/)).toBeInTheDocument()
    expect(screen.queryByText('Add a experience section')).not.toBeInTheDocument()
  })
})

describe('AuditReport edit button', () => {
  it('offers to edit the resume only when it can', () => {
    const onEdit = vi.fn()
    const { rerender } = render(<AuditReport fileName="resume.pdf" result={cv()} />)
    expect(screen.queryByRole('button', { name: 'Edit your resume' })).not.toBeInTheDocument()

    rerender(<AuditReport fileName="resume.pdf" result={cv()} onEdit={onEdit} />)
    screen.getByRole('button', { name: 'Edit your resume' }).click()
    expect(onEdit).toHaveBeenCalledOnce()
  })
})

describe('AuditReport delete', () => {
  it('asks before deleting, and can be cancelled', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    render(<AuditReport fileName="resume.pdf" result={cv()} onDelete={onDelete} />)

    await user.click(screen.getByRole('button', { name: 'Delete report' }))
    expect(screen.getByText(/This can't be undone/)).toHaveFocus()
    expect(onDelete).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Delete report' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Delete report' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('can delete a report even when the PDF had no text to edit', () => {
    render(
      <AuditReport
        fileName="scan.pdf"
        result={cv({ header: [], sections: [] })}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Edit your resume' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete report' })).toBeInTheDocument()
  })
})
