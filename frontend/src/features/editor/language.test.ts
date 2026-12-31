import { cvSections, section } from '../../test/cvFixtures'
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

  it("tells the resume's language from its text, defaulting to English", () => {
    const finnish = cvSections({
      language: 'en',
      sections: [section('experience', 'KOKEMUS', ['Kehittänyt React- ja Go-sovelluksia'])],
    })
    expect(detectLanguage(finnish)).toBe('fi')
    const english = cvSections({
      language: 'fi',
      sections: [section('experience', 'Experience', ['Built apps with React and Go'])],
    })
    expect(detectLanguage(english)).toBe('en')
    expect(detectLanguage(cvSections({ sections: [] }))).toBe('en')
  })
})
