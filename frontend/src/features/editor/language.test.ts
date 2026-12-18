import { cvSections } from '../../test/cvFixtures'
import type { CvSections } from '../../types/cv'
import { detectLanguage, headingName, headingNames, headingOptionLabel } from './language'

describe('resume language', () => {
  it('names standard headings in English and Finnish', () => {
    expect(headingName('experience', 'en')).toBe('Experience')
    expect(headingName('experience', 'fi')).toBe('Työkokemus')
    expect(headingNames('fi')).toMatchObject({ education: 'Koulutus', skills: 'Osaaminen' })
  })

  it('labels a Finnish heading choice with its English meaning', () => {
    expect(headingOptionLabel('skills', 'fi')).toBe('Osaaminen (Skills)')
    expect(headingOptionLabel('skills', 'en')).toBe('Skills')
  })

  it("takes the resume's language from the backend, defaulting to English", () => {
    expect(detectLanguage(cvSections({ language: 'fi' }))).toBe('fi')
    expect(detectLanguage(cvSections({ language: 'en' }))).toBe('en')
    const unknown = { ...cvSections(), language: 'sv' } as unknown as CvSections
    expect(detectLanguage(unknown)).toBe('en')
  })
})
