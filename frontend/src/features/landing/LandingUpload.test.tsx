import { render, screen, within } from '@testing-library/react'
import { emptyChecklist, suggest } from '../../test/cvFixtures'
import userEvent from '@testing-library/user-event'
import type { CvSections } from '../../types/cv'
import { LandingScreen } from './LandingScreen'

const report: CvSections = {
  rulesetVersion: 1,
  header: [{ lines: [{ page: 1, text: 'Jane Example', bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } }] }],
  sections: [],
  language: 'en',
  checklist: emptyChecklist,
  suggestions: [suggest.addSection('summary')],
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

  it('sends the chosen PDF for checking and shows the report in the hero', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(() => Promise.resolve(Response.json(report)))
    vi.stubGlobal('fetch', fetchMock)
    render(<LandingScreen />)

    await user.upload(fileInput(), resumeFile())

    expect(await screen.findByText('Add a summary section')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(url).toMatch(/\/api\/cv\/sections\?lang=en$/)
    const hero = screen.getByRole('region', {
      name: 'Get your resume past the software and in front of a person.',
    })
    expect(within(hero).getByRole('region', { name: 'Your report resume.pdf' })).toBeInTheDocument()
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
