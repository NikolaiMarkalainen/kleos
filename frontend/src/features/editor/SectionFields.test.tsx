import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section } from '../../test/cvFixtures'
import { EditorScreen } from './EditorScreen'

function renderEditor(sections: ReturnType<typeof section>[]) {
  sessionStorage.clear()
  const report = cvSections({ sections })
  render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
  return {
    user: userEvent.setup(),
    preview: screen.getByRole('article', { name: 'Resume preview' }),
  }
}

describe('section fields', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('splits jobs into entries without AI and adds more of them, dates first', async () => {
    const { user, preview } = renderEditor([
      section('experience', 'Experience', ['Engineer 2020 – 2022', 'Acme', '• Built it']),
    ])
    await user.click(screen.getByRole('button', { name: 'Edit as separate entries' }))
    expect(screen.getByRole('textbox', { name: 'Start' })).toHaveValue('2020')
    expect(screen.getByRole('textbox', { name: 'Job description' })).toHaveValue('Built it')

    await user.click(screen.getByRole('button', { name: 'Add a job' }))
    expect(screen.getAllByRole('textbox', { name: 'Start' })[1]).toHaveFocus()
    await user.keyboard('2023{Tab}Present{Tab}Lead')
    expect(screen.getAllByRole('textbox', { name: 'Job title' })[1]).toHaveValue('Lead')
    expect(preview).toHaveTextContent('2023 – Present')
  })

  it('shows which part of the skills is bold', async () => {
    const { user, preview } = renderEditor([section('skills', 'Skills', ['React, Rust'])])
    const list = screen.getByRole('textbox', { name: 'Plain list (not bold)' })
    expect(list).toHaveValue('React, Rust')

    await user.click(screen.getByRole('button', { name: 'Add a named group' }))
    await user.keyboard('Dev: tools')
    await user.type(screen.getByRole('textbox', { name: 'Skills in this group' }), 'Git, Docker')
    expect(screen.getByRole('textbox', { name: 'Group name (bold)' })).toHaveValue('Dev tools')
    expect(within(preview).getByText('Dev tools:')).toHaveClass('font-bold')
    expect(within(preview).getByText('React, Rust')).not.toHaveClass('font-bold')

    // A label typed into a plain list would be bold too, so it becomes a group.
    await user.clear(list)
    await user.type(list, 'Web: React')
    await user.tab()
    expect(screen.queryByRole('textbox', { name: /not bold/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('textbox', { name: 'Group name (bold)' })[0]).toHaveValue('Web')
    expect(within(preview).getByText('Web:')).toHaveClass('font-bold')

    await user.click(screen.getByRole('button', { name: 'Remove skills 1' }))
    expect(preview).not.toHaveTextContent('Web:')
  })

  it('describes a project from a GitHub link, and adds it only when told to', async () => {
    const project = {
      id: 'jane/chess', name: 'Chess', technologies: ['TypeScript'],
      highlights: ['Built a chess game.'], toCheck: ['Redis'],
    }
    const repo = { id: 'jane/chess', name: 'chess', description: 'A game', language: 'TypeScript', pushedAt: null }
    const fetchMock = vi.fn((url: string, _init?: RequestInit) =>
      Promise.resolve(
        Response.json(url.includes('/github/repos') ? { repos: [repo] } : { projects: [project], usage: {} }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { user, preview } = renderEditor([section('projects', 'Projects', ['Old app', '• Did things'])])
    await user.click(screen.getByRole('button', { name: 'Edit as separate entries' }))
    const github = screen.getByRole('region', { name: 'Describe a project from GitHub' })
    const link = within(github).getByRole('textbox', { name: 'GitHub link' })

    await user.type(link, 'https://example.com{Enter}')
    expect(within(github).getByRole('alert')).toHaveTextContent("isn't a GitHub link")
    expect(fetchMock).not.toHaveBeenCalled()

    // A profile: choose, then describe.
    await user.clear(link)
    await user.type(link, 'github.com/jane{Enter}')
    await user.click(await within(github).findByRole('checkbox', { name: /chess/ }))
    await user.click(within(github).getByRole('button', { name: 'Describe 1 project' }))
    const text = await within(github).findByRole('textbox', { name: 'Suggested description' })
    expect(github).toHaveTextContent('check it: Redis')
    expect(preview).not.toHaveTextContent('Built a chess game.')

    await user.type(text, '\nWon.')
    await user.click(within(github).getByRole('button', { name: 'Add to my projects' }))
    expect(preview).toHaveTextContent('Chess | TypeScript')
    expect(preview).toHaveTextContent('Won.')
    expect(preview).toHaveTextContent('Old app')
    expect(within(preview).getByRole('link', { name: 'github.com/jane/chess' })).toBeInTheDocument()

    // A repository: described right away, and it can replace the one that is there.
    await user.clear(link)
    await user.type(link, 'github.com/jane/chess{Enter}')
    await user.click(await within(github).findByRole('button', { name: 'Replace the one in my resume' }))
    expect(preview).not.toHaveTextContent('Won.')
    expect(screen.getAllByRole('textbox', { name: 'Description' })).toHaveLength(2)
    expect(JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body))).toEqual({ repos: ['jane/chess'] })
  })
})
