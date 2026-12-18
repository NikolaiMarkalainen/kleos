import { render, screen, within } from '@testing-library/react'
import App from './App'

const HEADLINE = 'Get your resume past the software and in front of a person.'

describe('App landing screen', () => {
  it('has exactly one h1, the headline', () => {
    render(<App />)
    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent(HEADLINE)
  })

  it('shows the app name', () => {
    render(<App />)
    expect(screen.getByText('Kleos')).toBeInTheDocument()
  })

  it('offers the upload button in the navbar, the hero and at the end', () => {
    render(<App />)
    expect(screen.getAllByRole('button', { name: 'Upload your resume' })).toHaveLength(3)
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Upload your resume' }),
    ).toBeInTheDocument()

    const hero = screen.getByRole('region', { name: HEADLINE })
    const heroButton = within(hero).getByRole('button', { name: 'Upload your resume' })
    expect(heroButton).toHaveAccessibleDescription('PDF file')

    const closing = screen.getByRole('region', {
      name: 'Your next application deserves a second look.',
    })
    expect(within(closing).getByRole('button', { name: 'Upload your resume' })).toBeInTheDocument()
  })

  it('explains why candidates get filtered out', () => {
    render(<App />)
    const region = screen.getByRole('region', { name: 'Why good candidates get filtered out' })
    expect(within(region).getByText(/software often has to read it first/)).toBeInTheDocument()
  })

  it('describes both features with a title and subtitle', () => {
    render(<App />)
    const region = screen.getByRole('region', { name: 'Two ways to get noticed' })
    expect(within(region).getByRole('heading', { level: 3, name: 'Audit your resume' })).toBeInTheDocument()
    expect(
      within(region).getByText('Find out what the software and the recruiter see.'),
    ).toBeInTheDocument()
    expect(
      within(region).getByRole('heading', { level: 3, name: 'Tailor it to the job' }),
    ).toBeInTheDocument()
    expect(
      within(region).getByText('Speak the language of the role you want.'),
    ).toBeInTheDocument()
  })

  it('lists the three steps in order', () => {
    render(<App />)
    const region = screen.getByRole('region', { name: 'How it works' })
    const list = within(region).getByRole('list')
    expect(list.tagName).toBe('OL')
    const steps = within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(steps).toEqual(['Upload your resume.', 'Read your report.', 'Tailor it to a job.'])
    expect(
      within(list).getByText(/Your versions stay saved for the next application\./),
    ).toBeInTheDocument()
  })

  it('lists the four principles, without the old storage claim', () => {
    render(<App />)
    const region = screen.getByRole('region', { name: 'Our principles' })
    const titles = within(region)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(titles).toEqual([
      'Nothing invented',
      'Every change explained',
      'Never used for training',
      'Your data, your call',
    ])
    expect(
      within(region).getByText('Download or delete your resumes and account anytime.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/nothing stored outside your machine/i)).not.toBeInTheDocument()
  })

  it('never skips a heading level', () => {
    render(<App />)
    const levels = screen
      .getAllByRole('heading')
      .map((h) => Number(h.tagName.slice(1)))
    levels.forEach((level, i) => {
      if (i > 0) expect(level - levels[i - 1]).toBeLessThanOrEqual(1)
    })
  })
})
