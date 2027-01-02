import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section } from '../../test/cvFixtures'
import { extraction } from '../../test/extractFixtures'
import { improvement } from '../../test/improveFixtures'
import { forgetUploadedFile, rememberUploadedFile } from '../upload/uploadedFile'
import { EditorScreen } from './EditorScreen'

const report = cvSections({
  sections: [section('experience', 'Experience', ['Software Engineer', 'I built the billing service'])],
})

/** Answers organize with the sample extraction, and improve with `improveAnswer`. */
function mockApi(improveAnswer: () => Response | Promise<Response> = () => Response.json(improvement())) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(url.includes('/extract') ? Response.json(extraction()) : improveAnswer()),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function organized() {
  const user = userEvent.setup()
  render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
  const tailor = screen.getByRole('region', { name: 'Tailor to a job' })
  expect(within(tailor).getByText(/We first sort your resume/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Organize into fields/ }))
  await screen.findByText(/Organized into fields/)
  return { user, tailor }
}

describe('TailorPanel', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    rememberUploadedFile('r1', new File(['%PDF'], 'resume.pdf', { type: 'application/pdf' }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetUploadedFile()
  })

  it('checks the match against a pasted job ad, missing required keywords first', async () => {
    const fetchMock = mockApi()
    const { user, tailor } = await organized()

    await user.type(within(tailor).getByRole('textbox', { name: 'Job ad (optional)' }), 'We need Kubernetes')
    await user.click(within(tailor).getByRole('button', { name: /Tailor my resume/ }))

    const body = JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body))
    expect(body.jobDescription).toBe('We need Kubernetes')
    expect(body.content.contact.email).toBeNull()
    expect(body.content.experience[0].highlights).toContain('I built the billing service')

    const match = await within(tailor).findByRole('region', { name: 'Job match' })
    expect(match).toHaveTextContent('57 of 100')
    expect(match).toHaveTextContent('Partial match')
    expect(match).toHaveTextContent('2 of 3 required keywords')
    const required = within(match).getByText('Required, but not in your resume').parentElement!
    expect(required).toHaveTextContent('Kubernetes')
    expect(within(match).getByText(/You wrote “Postgres”, the ad says “PostgreSQL”/)).toBeInTheDocument()

    // Adding the keyword yourself shows up straight away; nothing is added for you.
    expect(within(required).queryByText('Now in your resume')).not.toBeInTheDocument()
    const skills = screen.getAllByRole('textbox', { name: /not bold/ }).find((box) =>
      (box as HTMLTextAreaElement).value.includes('TypeScript'),
    )!
    await user.type(skills, ', Kubernetes')
    expect(within(required).getByText('Now in your resume')).toBeInTheDocument()
  })

  it('shows each rewrite before and after, and accepts, edits and rejects them', async () => {
    mockApi()
    const { user, tailor } = await organized()
    await user.click(within(tailor).getByRole('button', { name: 'Suggest rewrites' }))

    const review = await within(tailor).findByRole('region', { name: 'Suggested rewrites' })
    expect(review).toHaveTextContent('0 of 2 reviewed')
    expect(review).toHaveTextContent('We held back 1 suggestion that added facts')
    const bullet = within(review).getByRole('listitem', { name: /Software Engineer, Example Corp/ })
    expect(within(bullet).getByText('I built', { selector: 'del' })).toBeInTheDocument()
    expect(within(bullet).getByText('Built', { selector: 'ins' })).toBeInTheDocument()

    // Accept puts it in place of the old bullet.
    await user.click(within(bullet).getByRole('button', { name: /^Accept/ }))
    const highlights = screen.getAllByRole('textbox', { name: 'Job description' })[0]
    expect(highlights).toHaveValue('Built the billing service\nCut page load time by 35%')
    expect(review).toHaveTextContent('1 of 2 reviewed')

    // Undo puts the old one back.
    await user.click(within(review).getByRole('button', { name: /^Undo/ }))
    expect(highlights).toHaveValue('I built the billing service\nCut page load time by 35%')

    // Edit, then accept your own version.
    const again = within(review).getByRole('listitem', { name: /Software Engineer, Example Corp/ })
    await user.click(within(again).getByRole('button', { name: /^Edit/ }))
    const own = within(again).getByRole('textbox', { name: 'Your version' })
    await user.clear(own)
    await user.type(own, 'Built billing for 3 shops')
    await user.click(within(again).getByRole('button', { name: 'Accept my version' }))
    expect(highlights).toHaveValue('Built billing for 3 shops\nCut page load time by 35%')

    // Reject leaves the text alone.
    const summary = within(review).getByRole('listitem', { name: 'Summary (new)' })
    expect(summary).toHaveTextContent('Nothing yet')
    await user.click(within(summary).getByRole('button', { name: /^Reject/ }))
    expect(screen.queryByRole('heading', { name: 'Summary' })).not.toBeInTheDocument()
    expect(review).toHaveTextContent('2 of 2 reviewed')
  })

  it('previews the resume with every suggestion applied, and accepts them all at once', async () => {
    mockApi()
    const { user, tailor } = await organized()
    const bullet = 'Built the billing service'
    const summary = 'Software engineer with TypeScript, React and Rust.'
    expect(screen.queryByRole('radio', { name: 'With suggestions' })).not.toBeInTheDocument()
    await user.click(within(tailor).getByRole('button', { name: 'Suggest rewrites' }))

    // Shown right away and marked, but not in the resume yet.
    expect(await screen.findByRole('radio', { name: 'With suggestions' })).toBeChecked()
    const panel = screen.getByRole('region', { name: 'Preview' })
    expect(within(panel).getByText(bullet, { selector: 'mark' })).toBeInTheDocument()
    expect(within(panel).getByText(summary, { selector: 'mark' })).toBeInTheDocument()
    const highlights = screen.getAllByRole('textbox', { name: 'Job description' })[0]
    expect(highlights).toHaveValue('I built the billing service\nCut page load time by 35%')

    await user.click(screen.getByRole('radio', { name: 'Your version' }))
    expect(within(panel).queryByText(bullet)).not.toBeInTheDocument()
    expect(within(panel).getByText('I built the billing service')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'With suggestions' }))
    await user.click(within(panel).getByRole('button', { name: 'Accept all 2' }))
    expect(highlights).toHaveValue('Built the billing service\nCut page load time by 35%')
    expect(within(panel).getByText(summary)).toBeInTheDocument()
    expect(panel.querySelector('mark')).toBeNull()
    expect(screen.queryByRole('radio', { name: 'With suggestions' })).not.toBeInTheDocument()
    expect(tailor).toHaveTextContent('2 of 2 reviewed')
  })

  it('asks for missing facts and goes to the text', async () => {
    mockApi()
    const { user, tailor } = await organized()
    await user.click(within(tailor).getByRole('button', { name: 'Suggest rewrites' }))
    const questions = await within(tailor).findByRole('region', { name: 'Fill in the blanks' })
    expect(questions).toHaveTextContent('How many customers used the billing service?')
    await user.click(within(questions).getAllByRole('button', { name: 'Go to the text' })[0])
    expect(screen.getAllByRole('textbox', { name: 'Job description' })[0]).toHaveFocus()
  })

  it('sends the answers with the next check, and keeps them', async () => {
    const answers = [
      () => Response.json(improvement()),
      () => Response.json(improvement({ questions: [] })),
    ]
    const fetchMock = mockApi(() => answers.shift()!())
    const { user, tailor } = await organized()
    await user.click(within(tailor).getByRole('button', { name: 'Suggest rewrites' }))
    const blanks = await within(tailor).findByRole('region', { name: 'Fill in the blanks' })
    expect(within(blanks).queryByRole('button', { name: /Update suggestions/ })).not.toBeInTheDocument()

    await user.type(within(blanks).getByRole('textbox', { name: /How many customers/ }), 'About 200')
    await user.click(within(blanks).getByRole('button', { name: /Update suggestions/ }))

    const body = JSON.parse(String((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body))
    expect(body.answers).toEqual([
      {
        path: 'experience[0]',
        question: 'How many customers used the billing service?',
        answer: 'About 200',
      },
    ])
    // Not asked again, but still there to change.
    await user.click(await within(tailor).findByText('1 answer you already gave'))
    expect(await within(tailor).findByRole('textbox', { name: /How many customers/ })).toHaveValue('About 200')
    expect(within(tailor).queryByRole('textbox', { name: /Kubernetes/ })).not.toBeInTheDocument()
  })

  it('shows next to the answers that an update is running, and why it failed', async () => {
    let fail: (response: Response) => void = () => {}
    const answers = [
      () => Response.json(improvement()),
      () => new Promise<Response>((resolve) => (fail = resolve)),
    ]
    mockApi(() => answers.shift()!())
    const { user, tailor } = await organized()
    await user.click(within(tailor).getByRole('button', { name: 'Suggest rewrites' }))
    const blanks = await within(tailor).findByRole('region', { name: 'Fill in the blanks' })
    await user.type(within(blanks).getByRole('textbox', { name: /How many customers/ }), 'About 200')
    await user.click(within(blanks).getByRole('button', { name: /Update suggestions/ }))
    expect(within(blanks).getByRole('button', { name: /Updating suggestions/ })).toBeDisabled()

    fail(Response.json({ error: { code: 'ai_busy', message: 'x' } }, { status: 503 }))
    expect(await within(blanks).findByRole('button', { name: /Update suggestions/ })).toBeEnabled()
    expect(blanks).toHaveTextContent(within(tailor).getByRole('alert').textContent!.replace(/^\W+/, ''))
    expect(within(blanks).getByRole('textbox', { name: /How many customers/ })).toHaveValue('About 200')
  })

  it('measures the same ad against the same keywords, and a new ad against new ones', async () => {
    const fetchMock = mockApi()
    const { user, tailor } = await organized()
    const sent = (call: number) =>
      JSON.parse(String((fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1].body))
    const ad = within(tailor).getByRole('textbox', { name: 'Job ad (optional)' })

    await user.type(ad, 'We need Kubernetes')
    await user.click(within(tailor).getByRole('button', { name: /Tailor my resume/ }))
    await user.click(await within(tailor).findByRole('button', { name: 'Check again' }))
    expect(sent(1).keywords).toBeUndefined()
    expect(sent(2).keywords.map((k: { term: string }) => k.term)).toContain('Kubernetes')

    await user.type(ad, ' and Go')
    await user.click(await within(tailor).findByRole('button', { name: 'Check again' }))
    expect(sent(3).keywords).toBeUndefined()
  })

  it('says how to sign in to the local AI', async () => {
    mockApi(() => Response.json({ error: { code: 'ai_not_signed_in', message: 'x' } }, { status: 503 }))
    const { user, tailor } = await organized()
    await user.click(within(tailor).getByRole('button', { name: 'Suggest rewrites' }))
    expect(await within(tailor).findByRole('alert')).toHaveTextContent(/Run “claude” in a terminal/)
  })

  it('stops a too-long job ad before sending', async () => {
    const fetchMock = mockApi()
    const { user, tailor } = await organized()
    const ad = within(tailor).getByRole('textbox', { name: 'Job ad (optional)' })
    await user.click(ad)
    await user.paste('x'.repeat(15_001))
    expect(within(tailor).getByRole('alert')).toHaveTextContent(/too long/)
    expect(ad).toHaveAttribute('aria-invalid', 'true')
    await user.click(within(tailor).getByRole('button', { name: /Tailor my resume/ }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  function renderUnsorted() {
    render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
    return { user: userEvent.setup(), tailor: screen.getByRole('region', { name: 'Tailor to a job' }) }
  }

  it('sorts the resume and tailors it in one click', async () => {
    const fetchMock = mockApi()
    const { user, tailor } = renderUnsorted()
    await user.type(within(tailor).getByRole('textbox', { name: 'Job ad (optional)' }), 'We need Kubernetes')
    await user.click(within(tailor).getByRole('button', { name: /Tailor my resume/ }))

    expect(await within(tailor).findByRole('region', { name: 'Job match' })).toHaveTextContent('57 of 100')
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      expect.stringContaining('/api/cv/extract'),
      expect.stringContaining('/api/cv/improve'),
    ])
    const body = JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body))
    expect(body.jobDescription).toBe('We need Kubernetes')
    expect(body.content.experience[0].highlights).toContain('I built the billing service')

    // The rewrites are tied to the sorted entries, so they can be accepted.
    const review = within(tailor).getByRole('region', { name: 'Suggested rewrites' })
    const bullet = within(review).getByRole('listitem', { name: /Software Engineer, Example Corp/ })
    await user.click(within(bullet).getByRole('button', { name: /^Accept/ }))
    expect(screen.getAllByRole('textbox', { name: 'Job description' })[0]).toHaveValue(
      'Built the billing service\nCut page load time by 35%',
    )
  })

  it('stops after a failed sort, and says why once', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(Response.json({ error: { code: 'ai_not_signed_in', message: 'x' } }, { status: 503 })),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { user, tailor } = renderUnsorted()
    await user.click(within(tailor).getByRole('button', { name: /Suggest rewrites/ }))
    expect(await within(tailor).findByRole('alert')).toHaveTextContent(/Run “claude” in a terminal/)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(within(tailor).getByRole('button', { name: /Suggest rewrites/ })).toBeInTheDocument()
  })

  it('can be cancelled while sorting, and then does not tailor', async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { user, tailor } = renderUnsorted()
    await user.click(within(tailor).getByRole('button', { name: /Suggest rewrites/ }))
    expect(within(tailor).getByText(/Step 1 of 2/)).toBeInTheDocument()
    await user.click(within(tailor).getByRole('button', { name: 'Cancel' }))
    expect(within(tailor).getByRole('button', { name: /Suggest rewrites/ })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('asks for the PDF after a reload, then goes on by itself', async () => {
    forgetUploadedFile()
    mockApi()
    const { user, tailor } = renderUnsorted()
    expect(within(tailor).getByRole('button', { name: /Choose your PDF and continue/ })).toBeInTheDocument()
    await user.upload(
      screen.getByTestId('tailor-file-input'),
      new File(['%PDF'], 'resume.pdf', { type: 'application/pdf' }),
    )
    expect(await within(tailor).findByRole('region', { name: 'Suggested rewrites' })).toBeInTheDocument()
  })

  it('explains AI errors', async () => {
    mockApi(() => Response.json({ error: { code: 'rate_limited', message: 'x' } }, { status: 429 }))
    const { user, tailor } = await organized()
    await user.click(within(tailor).getByRole('button', { name: 'Suggest rewrites' }))
    expect(await within(tailor).findByRole('alert')).toHaveTextContent(/limit for AI suggestions/)
  })
})
