import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section, suggest } from '../../test/cvFixtures'
import { EditorScreen } from './EditorScreen'

// There is no CSS in these tests, so what is out of sight is checked by its `hidden` class.
const shown = (element: HTMLElement) => element.closest('.hidden') === null

function renderEditor() {
  sessionStorage.clear()
  const report = cvSections({
    sections: [
      section('summary', 'Summary', ['An engineer.']),
      section('projects', 'Projects', ['Chess | Rust', 'github.com/jane/chess', '• Built a server']),
    ],
    suggestions: [suggest.addSection('education')],
  })
  render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
  return {
    user: userEvent.setup(),
    preview: screen.getByRole('article', { name: 'Resume preview' }),
  }
}

describe('editing on the page', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('opens the fields of the part that is clicked, and only those', async () => {
    const { user, preview } = renderEditor()
    const contact = screen.getByRole('textbox', { name: 'Name and contact details' })
    const [summary] = screen.getAllByRole('textbox', { name: 'Text' })
    expect(shown(contact)).toBe(false)
    expect(shown(summary)).toBe(false)

    await user.click(within(preview).getByText('An engineer.'))
    expect(screen.getByRole('heading', { level: 2, name: 'Summary' })).toHaveFocus()
    expect(shown(summary)).toBe(true)
    expect(shown(contact)).toBe(false)
    expect(preview.querySelectorAll('[data-selected]')).toHaveLength(1)

    await user.click(preview.querySelector('header')!)
    expect(shown(contact)).toBe(true)
    expect(shown(summary)).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(shown(contact)).toBe(false)
    expect(preview.querySelector('[data-selected]')).toBeNull()
  })

  it('opens a single entry, also from a link in it, and goes back to its section', async () => {
    const { user, preview } = renderEditor()
    await user.click(within(preview).getByText('Chess | Rust'))
    await user.click(screen.getByRole('button', { name: 'Edit as separate entries' }))
    const title = screen.getByRole('textbox', { name: 'Project' })
    expect(shown(title)).toBe(false)

    await user.click(within(preview).getAllByRole('link', { name: /chess/i })[0])
    expect(shown(title)).toBe(true)
    expect(shown(screen.getByRole('button', { name: 'Add a project' }))).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Back to Projects' }))
    expect(shown(title)).toBe(false)
    expect(shown(screen.getByRole('button', { name: 'Add a project' }))).toBe(true)

    // A new entry opens right away.
    await user.click(screen.getByRole('button', { name: 'Add a project' }))
    const added = screen.getAllByRole('textbox', { name: 'Start' })[1]
    expect(added).toHaveFocus()
    expect(shown(added)).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Back to Projects' }))

    // Removing the open entry leaves its section open.
    await user.click(screen.getByRole('button', { name: /^Edit Chess/ }))
    expect(title.closest('li')).toContainElement(document.activeElement as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }))
    expect(screen.getByRole('heading', { level: 2, name: 'Projects' })).toBeInTheDocument()
  })

  it('adds a missing section by clicking its outline, and opens it', async () => {
    const { user, preview } = renderEditor()
    await user.click(within(preview).getByTestId('missing-section'))
    expect(screen.getByRole('textbox', { name: 'Start' })).toHaveFocus()
    expect(shown(screen.getByRole('textbox', { name: 'Start' }))).toBe(true)
  })

  it('rewrites one entry as asked, sending only that entry', async () => {
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(
        Response.json({ highlights: ['Built a fast server.', 'Used Redis.'], reason: 'Shorter.', toCheck: ['Redis'], usage: {} }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { user, preview } = renderEditor()
    await user.click(within(preview).getByText('Chess | Rust'))
    await user.click(screen.getByRole('button', { name: 'Edit as separate entries' }))
    const tool = screen.getByRole('region', { name: 'Improve this with AI' })
    await user.click(within(tool).getByRole('textbox', { name: 'What should change? (optional)' }))
    await user.paste('Say it is fast')
    await user.click(within(tool).getByRole('button', { name: 'Suggest a new text' }))

    expect(await within(tool).findByRole('textbox', { name: 'Suggested text' })).toHaveValue(
      'Built a fast server.\nUsed Redis.',
    )
    expect(tool).toHaveTextContent('check it: Redis')
    expect(preview).toHaveTextContent('Built a server')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('/api/cv/entry?lang=en')
    const sent = JSON.parse(String(init!.body))
    expect(sent).toMatchObject({ instructions: 'Say it is fast', entry: { highlights: ['Built a server'] } })
    expect(JSON.stringify(sent)).not.toContain('An engineer.')

    await user.click(within(tool).getByRole('button', { name: 'Use this text' }))
    expect(preview).toHaveTextContent('Built a fast server.')
    await user.click(within(tool).getByRole('button', { name: 'Undo' }))
    expect(preview).toHaveTextContent('Built a server')
  })
})
