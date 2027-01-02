import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section, suggest } from '../../test/cvFixtures'
import { extraction } from '../../test/extractFixtures'
import { forgetUploadedFile, rememberUploadedFile } from '../upload/uploadedFile'
import { EditorScreen } from './EditorScreen'

const report = cvSections({
  sections: [
    section('experience', 'Experience', ['Software Engineer | Example Corp', 'I built the billing service']),
    section('other', 'MY JOURNEY', ['Hiked a lot'], false),
  ],
  suggestions: [suggest.rename('MY JOURNEY')],
})
const pdf = new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' })

function renderEditor() {
  render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
  return {
    panel: screen.getByRole('region', { name: 'Sort into fields' }),
    preview: screen.getByRole('article', { name: 'Resume preview' }),
  }
}

/** A fetch that answers when `answer` is called, and rejects when aborted. */
function pendingFetch() {
  let answer: (response: Response) => void = () => {}
  const fetchMock = vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        answer = resolve
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        )
      }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, answer: (response: Response) => answer(response) }
}

describe('OrganizePanel', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    rememberUploadedFile('r1', pdf)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetUploadedFile()
  })

  it('organizes into entries, shows entry findings, and can be undone', async () => {
    const user = userEvent.setup()
    const { fetchMock, answer } = pendingFetch()
    const { panel, preview } = renderEditor()

    await user.click(within(panel).getByRole('button', { name: /Organize into fields/ }))
    expect(within(panel).getByText(/Organizing your resume/)).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/cv/extract?lang=en')

    answer(Response.json(extraction()))
    expect(await within(panel).findByText(/Organized into fields/)).toBeInTheDocument()
    expect(within(panel).getByText(/We left out 1 item/)).toBeInTheDocument()

    // Jobs are now fields; the preview puts the dates on the title line.
    expect(screen.getAllByRole('textbox', { name: 'Job title' })[0]).toHaveValue('Software Engineer')
    expect(within(preview).getByText('Jan 2022 – Mar 2024')).toBeInTheDocument()
    expect(within(preview).queryByText(/Led a team of 50/)).not.toBeInTheDocument()

    // The AI's findings join the list: report's 1 plus 2.
    const suggestions = screen.getByRole('region', { name: 'Suggestions' })
    expect(within(suggestions).getByText('0 of 3 fixed')).toBeInTheDocument()
    const dates = within(suggestions).getByText('Add dates to this job').closest('li')!
    expect(dates).toHaveTextContent('About: Junior Developer')

    await user.type(screen.getAllByRole('textbox', { name: 'Start' })[1], '2020')
    expect(within(suggestions).getByText('1 of 3 fixed')).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Undo organizing' }))
    expect(screen.queryByRole('textbox', { name: 'Job title' })).not.toBeInTheDocument()
    expect(within(suggestions).getByText('0 of 1 fixed')).toBeInTheDocument()
  })

  it('links a project to its address, in the preview and so in the PDF', async () => {
    const user = userEvent.setup()
    const { answer } = pendingFetch()
    const { panel, preview } = renderEditor()
    await user.click(within(panel).getByRole('button', { name: /Organize into fields/ }))
    const organized = extraction()
    organized.content.projects = [{ name: 'Chess | TypeScript', link: 'github.com/jane/chess', highlights: [] }]
    answer(Response.json(organized))
    await within(panel).findByText(/Organized into fields/)
    for (const name of ['Chess', 'github.com/jane/chess']) {
      expect(within(preview).getByRole('link', { name })).toHaveAttribute('href', 'https://github.com/jane/chess')
    }
  })

  it('jumps to the bullet a finding is about', async () => {
    const user = userEvent.setup()
    const { answer } = pendingFetch()
    const { panel } = renderEditor()
    await user.click(within(panel).getByRole('button', { name: /Organize into fields/ }))
    answer(Response.json(extraction()))
    await within(panel).findByText(/Organized into fields/)

    const suggestions = screen.getByRole('region', { name: 'Suggestions' })
    const item = within(suggestions).getByText('Leave out "I"').closest('li')!
    await user.click(within(item).getByRole('button', { name: 'Go to the entry' }))
    const bullets = screen.getAllByRole('textbox', { name: 'Job description' })[0] as HTMLTextAreaElement
    expect(bullets).toHaveFocus()
    expect(bullets.value.slice(bullets.selectionStart, bullets.selectionEnd)).toBe(
      'I built the billing service',
    )
  })

  it('finds an unwanted line inside an entry', async () => {
    const user = userEvent.setup()
    const { answer } = pendingFetch()
    render(
      <EditorScreen
        reportId="r1"
        fileName="resume.pdf"
        report={{ ...report, suggestions: [suggest.remove('Cut page load time by 35%')] }}
        onBack={vi.fn()}
      />,
    )
    const panel = screen.getByRole('region', { name: 'Sort into fields' })
    await user.click(within(panel).getByRole('button', { name: /Organize into fields/ }))
    answer(Response.json(extraction()))
    await within(panel).findByText(/Organized into fields/)

    await user.click(screen.getByRole('button', { name: 'Go to the line' }))
    expect(screen.getAllByRole('textbox', { name: 'Job description' })[0]).toHaveFocus()
  })

  it('can be cancelled, leaving the draft as it was', async () => {
    const user = userEvent.setup()
    const { fetchMock } = pendingFetch()
    const { panel } = renderEditor()
    await user.click(within(panel).getByRole('button', { name: /Organize into fields/ }))
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))

    const signal = (fetchMock.mock.calls[0][1] as RequestInit).signal
    expect(signal?.aborted).toBe(true)
    expect(within(panel).getByRole('button', { name: /Organize into fields/ })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Job title' })).not.toBeInTheDocument()
  })

  it('explains when the AI is not available, and keeps the text editor', async () => {
    const user = userEvent.setup()
    const { answer } = pendingFetch()
    const { panel } = renderEditor()
    await user.click(within(panel).getByRole('button', { name: /Organize into fields/ }))
    answer(Response.json({ error: { code: 'rate_limited', message: 'x' } }, { status: 429 }))

    expect(await within(panel).findByRole('alert')).toHaveTextContent(/limit for organizing/)
    expect(within(panel).getByRole('button', { name: /Try again/ })).toBeInTheDocument()
    expect(screen.getAllByRole('textbox', { name: 'Text' }).length).toBeGreaterThan(0)
  })

  it('asks for the PDF again after a reload, and uses the chosen file', async () => {
    forgetUploadedFile()
    const user = userEvent.setup()
    const { fetchMock, answer } = pendingFetch()
    const { panel } = renderEditor()
    expect(within(panel).getByText(/we need your PDF again/)).toBeInTheDocument()

    await user.upload(screen.getByTestId('organize-file-input'), pdf)
    const init = fetchMock.mock.calls[0][1] as RequestInit
    expect((init.body as FormData).get('file')).toBe(pdf)
    answer(Response.json(extraction()))
    expect(await within(panel).findByText(/Organized into fields/)).toBeInTheDocument()
  })
})
