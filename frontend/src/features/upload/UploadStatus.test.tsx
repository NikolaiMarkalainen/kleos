import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ParsedPdf } from '../../types/pdf'
import { UploadStatus } from './UploadStatus'

function parsed(overrides: Partial<ParsedPdf> = {}): ParsedPdf {
  return {
    pageCount: 1,
    pages: [
      { number: 1, width: 595, height: 842, blocks: [], text: 'Jane Example\nSkills', streamText: null },
    ],
    hasExtractableText: true,
    ...overrides,
  }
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
    expect(screen.getByText('Reading resume.pdf…')).toBeInTheDocument()
  })

  it('reports the page count with the right plural, and shows the text on request', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <UploadStatus state={{ status: 'done', fileName: 'resume.pdf', result: parsed() }} />,
    )
    expect(screen.getByText('Read 1 page from resume.pdf.')).toBeInTheDocument()

    await user.click(screen.getByText('Show the text we found'))
    expect(screen.getByRole('region', { name: 'Page 1' })).toHaveTextContent('Jane Example')

    rerender(
      <UploadStatus
        state={{ status: 'done', fileName: 'resume.pdf', result: parsed({ pageCount: 2 }) }}
      />,
    )
    expect(screen.getByText('Read 2 pages from resume.pdf.')).toBeInTheDocument()
  })

  it('warns when the PDF has no text, and offers no empty preview', () => {
    render(
      <UploadStatus
        state={{
          status: 'done',
          fileName: 'scan.pdf',
          result: parsed({ hasExtractableText: false }),
        }}
      />,
    )
    expect(screen.getByText(/couldn't find any text in this PDF/)).toBeInTheDocument()
    expect(screen.queryByText('Show the text we found')).not.toBeInTheDocument()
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
