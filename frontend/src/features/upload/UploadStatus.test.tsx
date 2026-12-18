import { render, screen } from '@testing-library/react'
import { emptyChecklist, suggest } from '../../test/cvFixtures'
import type { CvSections } from '../../types/cv'
import { UploadStatus } from './UploadStatus'

const sections: CvSections = {
  rulesetVersion: 1,
  header: [{ lines: [{ page: 1, text: 'Jane Example', bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } }] }],
  sections: [],
  language: 'en',
  checklist: emptyChecklist,
  suggestions: [suggest.addSection('education')],
}

describe('UploadStatus', () => {
  it('renders an empty live region while idle', () => {
    const { container } = render(<UploadStatus state={{ status: 'idle' }} />)
    const region = container.querySelector('[aria-live="polite"]')
    expect(region).toBeInTheDocument()
    expect(region).toBeEmptyDOMElement()
  })

  it('says which file is being read', () => {
    render(<UploadStatus state={{ status: 'reading', fileName: 'resume.pdf' }} />)
    expect(screen.getByText('Checking resume.pdf…')).toBeInTheDocument()
  })

  it('shows the report once the check is done', () => {
    render(<UploadStatus state={{ status: 'done', fileName: 'resume.pdf', result: sections }} />)
    expect(screen.getByRole('region', { name: 'Your report resume.pdf' })).toBeInTheDocument()
    expect(screen.getByText('Add a education section')).toBeInTheDocument()
  })

  it('shows a specific message for known errors as an alert', () => {
    render(<UploadStatus state={{ status: 'failed', fileName: 'notes.txt', errorCode: 'not_pdf' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent("That file isn't a PDF.")
  })

  it('falls back to a generic message for unknown errors', () => {
    render(
      <UploadStatus state={{ status: 'failed', fileName: 'x.pdf', errorCode: 'internal_error' }} />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong reading your resume.')
  })
})
