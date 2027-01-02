import { StrictMode } from 'react'
import { render, screen, within } from '@testing-library/react'
import { emptyChecklist, suggest } from './test/cvFixtures'
import { extraction } from './test/extractFixtures'
import { improvement } from './test/improveFixtures'
import userEvent from '@testing-library/user-event'
import App from './App'
import type { CvSections } from './types/cv'

const box = { x0: 0, y0: 0, x1: 0, y1: 0 }
const report: CvSections = {
  rulesetVersion: 1,
  header: [{ lines: [{ page: 1, text: 'Jane Example', bbox: box }] }],
  sections: [
    {
      kind: 'skills',
      heading: { page: 1, text: 'Skills', bbox: box },
      standardHeading: true,
      blocks: [{ lines: [{ page: 1, text: 'Rust', bbox: box }] }],
    },
  ],
  language: 'en',
  checklist: emptyChecklist,
  suggestions: [suggest.addSection('experience')],
}

const pdf = (name: string) => new File(['%PDF-1.4'], name, { type: 'application/pdf' })

describe('App: the editor is its own page', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    window.scrollTo = vi.fn() as typeof window.scrollTo
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json(report))))
  })

  afterEach(() => vi.unstubAllGlobals())

  it('opens /edit from the report, and the edits survive going back and forth', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await user.upload(screen.getByTestId('resume-file-input'), pdf('resume.pdf'))

    await user.click(await screen.findByRole('button', { name: 'Edit your resume' }))
    expect(window.location.pathname).toBe('/edit')
    expect(document.title).toBe('Edit your resume · Kleos')
    expect(screen.getByRole('heading', { level: 1, name: 'Edit your resume' })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Upload your resume' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: 'Name and contact details' }), '\njane@example.com')

    await user.click(screen.getByRole('button', { name: /Back to your report/ }))
    expect(window.location.pathname).toBe('/')
    expect(screen.getByRole('button', { name: 'Edit your resume' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Edit your resume' }))
    expect(screen.getByRole('textbox', { name: 'Name and contact details' })).toHaveValue(
      'Jane Example\njane@example.com',
    )

    // A reload of /edit (a fresh mount) finds the same draft.
    unmount()
    render(<App />)
    expect(screen.getByRole('textbox', { name: 'Name and contact details' })).toHaveValue(
      'Jane Example\njane@example.com',
    )
  })

  it('goes to the top of the home page from the logo, keeping the edits', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.upload(screen.getByTestId('resume-file-input'), pdf('resume.pdf'))
    await user.click(await screen.findByRole('button', { name: 'Edit your resume' }))
    await user.type(screen.getByRole('textbox', { name: 'Name and contact details' }), ' edited')
    vi.mocked(window.scrollTo).mockClear()

    await user.click(screen.getByRole('link', { name: 'Kleos' }))
    expect(window.location.pathname).toBe('/')
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
    expect(screen.getByRole('button', { name: 'Edit your resume' })).not.toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Edit your resume' }))
    expect(screen.getByRole('textbox', { name: 'Name and contact details' })).toHaveValue(
      'Jane Example edited',
    )
  })

  it('tailors straight from the report, starting only once', async () => {
    const fetchMock = vi.fn((url: string, _init?: RequestInit) =>
      Promise.resolve(
        Response.json(
          url.includes('/extract') ? extraction() : url.includes('/improve') ? improvement() : report,
        ),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const calls = (path: string) => fetchMock.mock.calls.filter(([url]) => url.includes(path))
    const user = userEvent.setup()
    render(<App />, { wrapper: StrictMode })
    await user.upload(screen.getByTestId('resume-file-input'), pdf('resume.pdf'))

    // Nothing to tailor to yet: say so, and stay.
    await user.click(await screen.findByRole('button', { name: 'Tailor my resume' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Paste the job ad first.')
    const jobAd = screen.getByRole('textbox', { name: 'Job ad' })
    expect(jobAd).toHaveFocus()

    await user.type(jobAd, 'We need Kubernetes')
    await user.click(screen.getByRole('button', { name: 'Tailor my resume' }))
    expect(window.location.pathname).toBe('/edit')
    expect(await screen.findByRole('region', { name: 'Job match' })).toHaveTextContent('57 of 100')
    const tailor = screen.getByRole('region', { name: 'Tailor to a job' })
    expect(within(tailor).getByRole('textbox', { name: 'Job ad (optional)' })).toHaveValue('We need Kubernetes')
    expect(calls('/extract')).toHaveLength(1)
    expect(calls('/improve')).toHaveLength(1)
    expect(JSON.parse(String(calls('/improve')[0][1]?.body)).jobDescription).toBe('We need Kubernetes')

    // Coming back to the editor the normal way doesn't spend another AI request.
    await user.click(screen.getByRole('button', { name: /Back to your report/ }))
    await user.click(screen.getByRole('button', { name: 'Edit your resume' }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(calls('/improve')).toHaveLength(1)
  })

  it('starts a fresh draft after a new upload', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.upload(screen.getByTestId('resume-file-input'), pdf('a.pdf'))
    await user.click(await screen.findByRole('button', { name: 'Edit your resume' }))
    await user.type(screen.getByRole('textbox', { name: 'Name and contact details' }), ' edited')
    await user.click(screen.getByRole('button', { name: /Back to your report/ }))

    await user.upload(screen.getByTestId('resume-file-input'), pdf('b.pdf'))
    await screen.findByRole('region', { name: 'Your report b.pdf' })
    await user.click(screen.getByRole('button', { name: 'Edit your resume' }))
    expect(screen.getByRole('textbox', { name: 'Name and contact details' })).toHaveValue(
      'Jane Example',
    )
  })

  it('offers the way back to upload when /edit has no resume', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/edit')
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'No resume to edit yet' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Go to upload' }))
    expect(window.location.pathname).toBe('/')
    expect(screen.getAllByRole('button', { name: 'Upload your resume' }).length).toBeGreaterThan(0)
  })

  it('deletes the report and the edits from the tab', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.upload(screen.getByTestId('resume-file-input'), pdf('resume.pdf'))
    await user.click(await screen.findByRole('button', { name: 'Edit your resume' }))
    await user.type(screen.getByRole('textbox', { name: 'Name and contact details' }), ' edited')
    await user.click(screen.getByRole('button', { name: /Back to your report/ }))

    await user.click(screen.getByRole('button', { name: 'Delete report' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(screen.getByText(/Report deleted/)).toHaveFocus()
    expect(screen.queryByRole('region', { name: /Your report/ })).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem('kleos:last-report')).toBeNull()
    expect(window.sessionStorage.getItem('kleos:draft')).toBeNull()

    window.history.pushState(null, '', '/edit')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'No resume to edit yet' }),
    ).toBeInTheDocument()
  })
})
