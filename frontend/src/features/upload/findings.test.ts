import type { SectionSuggestion } from '../../types/cv'
import { countBySeverity, pageOf, suggestionKey } from './findings'

const feedback = { title: 't', why: 'w', fix: 'f' }

const addEducation: SectionSuggestion = {
  type: 'add_section',
  kind: 'education',
  importance: 'required',
  ruleId: 'missing_section.education',
  severity: 'critical',
  ...feedback,
}
const addPhone: SectionSuggestion = {
  type: 'add_contact_field',
  field: 'phone',
  importance: 'required',
  ruleId: 'missing_contact.phone',
  severity: 'critical',
  ...feedback,
}
const rename = (heading: string, page: number): SectionSuggestion => ({
  type: 'rename_heading',
  heading,
  page,
  ruleId: 'non_standard_heading',
  severity: 'warning',
  ...feedback,
})
const birthDate: SectionSuggestion = {
  type: 'remove_content',
  page: 2,
  text: 'Date of birth: 1 Jan 1990',
  ruleId: 'unwanted.date_of_birth',
  severity: 'warning',
  ...feedback,
}

describe('countBySeverity', () => {
  it("counts the backend's severities, including zeros", () => {
    expect(countBySeverity([addEducation, addPhone, birthDate])).toEqual({
      critical: 2,
      warning: 1,
      suggestion: 0,
    })
  })
})

describe('pageOf', () => {
  it('gives the page for findings about one place, and nothing otherwise', () => {
    expect(pageOf(rename('MY JOURNEY', 1))).toBe(1)
    expect(pageOf(birthDate)).toBe(2)
    expect(pageOf(addEducation)).toBeUndefined()
    expect(pageOf(addPhone)).toBeUndefined()
  })
})

describe('suggestionKey', () => {
  it('tells apart findings from the same rule', () => {
    const keys = [addEducation, addPhone, rename('MY JOURNEY', 1), rename('HOBBIES & ME', 1), birthDate].map(
      suggestionKey,
    )
    expect(new Set(keys).size).toBe(keys.length)
  })
})
