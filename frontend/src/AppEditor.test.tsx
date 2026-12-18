import { render, screen } from '@testing-library/react'
import { emptyChecklist, suggest } from './test/cvFixtures'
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
