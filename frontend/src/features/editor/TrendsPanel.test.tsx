import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section } from '../../test/cvFixtures'
import { extraction } from '../../test/extractFixtures'
import type { SkillIdea } from '../../types/trends'
import { forgetUploadedFile, rememberUploadedFile } from '../upload/uploadedFile'
import { draftFromSections, draftReducer } from './draft'
import { EditorScreen } from './EditorScreen'

const idea = (skill: string, fit: SkillIdea['fit']): SkillIdea => ({
  skill,
  fit,
  reason: `Ads ask for ${skill}.`,
  relatedSkill: 'React',
  sourceTitle: 'Example ad',
  sourceUrl: 'https://example.com/ad',
})

describe('TrendsPanel', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    rememberUploadedFile('r1', new File(['%PDF'], 'resume.pdf', { type: 'application/pdf' }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetUploadedFile()
  })

  it('shows sourced skills in two groups and adds one only when the user has it', async () => {
    const user = userEvent.setup()
    const ideas = [idea('Next.js', 'may_have'), idea('Kubernetes', 'learn')]
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(Response.json(url.includes('/extract') ? extraction() : { ideas, usage: {} })),
    )
    vi.stubGlobal('fetch', fetchMock)
    const report = cvSections({ sections: [section('experience', 'Experience', ['Engineer'])] })
    render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Skills in demand' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Organize into fields/ }))
    const panel = await screen.findByRole('region', { name: 'Skills in demand' })

    await user.click(within(panel).getByRole('button', { name: /Find skills in demand/ }))
    expect(await within(panel).findByText('You may already have these')).toBeInTheDocument()
    expect(within(panel).getByText('Worth learning')).toBeInTheDocument()
    expect(within(panel).getAllByRole('link', { name: 'Source: Example ad' })[0]).toHaveAttribute(
      'href',
      'https://example.com/ad',
    )
    const preview = screen.getByRole('article', { name: 'Resume preview' })
    expect(preview).not.toHaveTextContent('Next.js')

    await user.click(within(panel).getByRole('button', { name: 'I have this, add it: Next.js' }))
    expect(preview).toHaveTextContent('TypeScript, React, Rust, Next.js')
    expect(preview).not.toHaveTextContent('Kubernetes')
    expect(within(panel).getByText('✓ In your resume')).toBeInTheDocument()
  })

  it('puts an added skill on its own line after grouped skills', () => {
    const cv = cvSections({ sections: [section('skills', 'Skills', ['Frontend: React, Redux'])] })
    const draft = draftReducer(draftFromSections(cv, 'en'), {
      type: 'addSkill',
      skill: 'Next.js',
      heading: 'Skills',
    })
    expect(draft.sections[0].body).toBe('Frontend: React, Redux\nNext.js')
  })
})
