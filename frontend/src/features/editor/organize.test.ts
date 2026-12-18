import { cvSections, section } from '../../test/cvFixtures'
import { extraction } from '../../test/extractFixtures'
import { draftFromSections, isEntryFindingResolved } from './draft'
import { draftFromExtraction } from './organize'

function previous(language: 'en' | 'fi' = 'en') {
  const draft = draftFromSections(
    cvSections({ sections: [section('other', 'MY JOURNEY', ['Hiked a lot'], false)] }),
    language,
  )
  return { ...draft, photo: 'data:image/jpeg;base64,AA', done: ['some:key'], jobAd: 'Rust job' }
}

describe('draftFromExtraction', () => {
  it('builds the header and sections in the usual order, jobs as entries', () => {
    const draft = draftFromExtraction(extraction(), previous())
    expect(draft.header).toBe('Jane Example\njane@example.com')
    expect(draft.sections.map((s) => s.heading)).toEqual([
      'Experience',
      'Skills',
      'Languages',
      'MY JOURNEY',
    ])
    const [experience, skills, languages, other] = draft.sections
    expect(experience.entries).toHaveLength(2)
    expect(experience.entries?.[0]).toMatchObject({
      title: 'Software Engineer',
      organization: 'Example Corp',
      start: 'Jan 2022',
      end: 'Mar 2024',
      bullets: 'I built the billing service\nCut page load time by 35%',
    })
    expect(experience.entries?.[1]).toMatchObject({ location: 'Helsinki', start: '', end: '' })
    expect(skills.body).toBe('TypeScript, React, Rust')
    expect(languages.body).toBe('Finnish – native')
    expect(other.body).toBe('• Hiked a lot')
  })

  it("keeps an unusual heading's origin, so its finding still applies", () => {
    const other = draftFromExtraction(extraction(), previous()).sections[3]
    expect(other).toMatchObject({
      kind: 'other',
      standardHeading: false,
      namedByKind: false,
      source: { heading: 'MY JOURNEY' },
    })
  })

  it('uses the resume language for headings', () => {
    const headings = draftFromExtraction(extraction(), previous('fi')).sections.map((s) => s.heading)
    expect(headings.slice(0, 3)).toEqual(['Työkokemus', 'Osaaminen', 'Kielitaito'])
  })

  it('carries over the photo, language and done marks, and counts what was left out', () => {
    const draft = draftFromExtraction(extraction(), previous())
    expect(draft.photo).toBe('data:image/jpeg;base64,AA')
    expect(draft.done).toEqual(['some:key'])
    expect(draft.jobAd).toBe('Rust job')
    expect(draft.leftOut).toBe(1)
    // What the AI made up is never in the draft.
    expect(JSON.stringify(draft.sections)).not.toContain('Led a team of 50')
  })

  it('ties each finding to its entry, and a bullet finding to that bullet', () => {
    const draft = draftFromExtraction(extraction(), previous())
    const [first, second] = draft.sections[0].entries ?? []
    const [dates, firstPerson] = draft.entryFindings ?? []
    expect(dates).toMatchObject({ entryId: second.id, subject: 'Junior Developer' })
    expect(firstPerson).toMatchObject({ entryId: first.id, bullet: 'I built the billing service' })
    expect(isEntryFindingResolved(draft, dates)).toBe(false)
    expect(isEntryFindingResolved(draft, firstPerson)).toBe(false)
  })

  it('drops findings whose path it cannot place', () => {
    const odd = extraction({
      findings: [{ ...extraction().findings[0], path: 'education[4]' }],
    })
    expect(draftFromExtraction(odd, previous()).entryFindings).toEqual([])
  })
})
