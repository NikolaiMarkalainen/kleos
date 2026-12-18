import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ParsedPdf } from '../../types/pdf'
import { LandingScreen } from './LandingScreen'

const parsed: ParsedPdf = {
  pageCount: 1,
  pages: [{ number: 1, width: 595, height: 842, blocks: [], text: 'Jane Example', streamText: null }],
  hasExtractableText: true,
}

function resumeFile(name = 'resume.pdf') {
  return new File(['%PDF-1.4'], name, { type: 'application/pdf' })
}

function fileInput() {
  return screen.getByTestId('resume-file-input') as HTMLInputElement
}

describe('LandingScreen upload', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => vi.unstubAllGlobals())

  it('opens the PDF file picker from every upload button', async () => {
    const user = userEvent.setup()
    render(<LandingScreen />)
    const click = vi.spyOn(fileInput(), 'click')

    for (const button of screen.getAllByRole('button', { name: 'Upload your resume' })) {
      await user.click(button)
    }
    expect(click).toHaveBeenCalledTimes(3)
    expect(fileInput()).toHaveAttribute('accept', 'application/pdf,.pdf')
  })

  it('sends the chosen PDF and reports what was read', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(() => Promise.resolve(Response.json(parsed)))
    vi.stubGlobal('fetch', fetchMock)
    render(<LandingScreen />)

    await user.upload(fileInput(), resumeFile())

    expect(await screen.findByText('Read 1 page from resume.pdf.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledOnce()
    const hero = screen.getByRole('region', {
      name: 'Get your resume past the software and in front of a person.',
    })
    expect(within(hero).getByText('Read 1 page from resume.pdf.')).toBeInTheDocument()
  })

  it("shows the server's error in plain language", async () => {
    const user = userEvent.setup({ applyAccept: false })
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json({ error: { code: 'not_pdf', message: 'not a pdf' } }, { status: 415 }),
        ),
      ),
    )
    render(<LandingScreen />)

    await user.upload(fileInput(), new File(['hello'], 'notes.txt', { type: 'text/plain' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("That file isn't a PDF.")
  })
})
