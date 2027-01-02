import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section } from '../../test/cvFixtures'
import { EditorScreen } from './EditorScreen'

describe('ProfileWriter', () => {
  beforeEach(() => {
    sessionStorage.clear()
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('writes from the resume, the job ad and the wishes, and only replaces the profile when told to', async () => {
    const user = userEvent.setup()
    const replies = ['Rust developer on Kafka.', 'Rust developer.']
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(
        Response.json({ text: replies.shift(), reason: 'Leads with Rust.', toCheck: ['Kafka'], usage: {} }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const sent = (call: number) => JSON.parse(String(fetchMock.mock.calls[call][1]!.body))
    const report = cvSections({
      sections: [
        section('summary', 'Summary', ['Old profile.']),
        section('projects', 'Projects', ['Chess | Rust', '• Built a server']),
      ],
    })
    render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
    const preview = screen.getByRole('article', { name: 'Resume preview' })
    await user.click(screen.getByRole('button', { name: 'Edit as separate entries' }))
    const writer = screen.getByRole('region', { name: 'Write my profile with AI' })

    await user.click(within(writer).getByRole('button', { name: 'Add a job ad' }))
    const jobAd = screen.getByRole('textbox', { name: 'Job ad (optional)' })
    expect(jobAd).toHaveFocus()
    await user.paste('We use Kafka')
    const wishes = within(writer).getByRole('textbox', { name: 'What should it say? (optional)' })
    await user.click(wishes)
    await user.paste('Lead with Rust')
    await user.click(within(writer).getByRole('checkbox', { name: 'Chess' }))
    await user.click(within(writer).getByRole('button', { name: 'Write my profile' }))

    const text = await within(writer).findByRole('textbox', { name: 'Suggested profile' })
    expect(text).toHaveValue('Rust developer on Kafka.')
    expect(writer).toHaveTextContent('check it: Kafka')
    expect(preview).toHaveTextContent('Old profile.')
    expect(sent(0)).toMatchObject({
      jobDescription: 'We use Kafka',
      instructions: 'Lead with Rust',
      bringOut: ['Chess'],
      content: { name: null, summary: 'Old profile.' },
    })
    expect(sent(0)).not.toHaveProperty('draft')

    // New wishes change the suggestion that is there.
    await user.click(wishes)
    await user.paste(', shorter')
    await user.click(within(writer).getByRole('button', { name: 'Change it with my instructions' }))
    await vi.waitFor(() => expect(text).toHaveValue('Rust developer.'))
    expect(sent(1)).toMatchObject({ draft: 'Rust developer on Kafka.', instructions: 'Lead with Rust, shorter' })
    expect(writer).not.toHaveTextContent('check it:')

    await user.click(within(writer).getByRole('button', { name: 'Use this profile' }))
    expect(preview).toHaveTextContent('Rust developer.')
    await user.click(within(writer).getByRole('button', { name: 'Undo' }))
    expect(preview).toHaveTextContent('Old profile.')
  })
})
