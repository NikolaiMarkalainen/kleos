import type {
  Checklist,
  ContactField,
  CvSections,
  Section,
  SectionKind,
  SectionSuggestion,
  Severity,
} from '../types/cv'

/** Builders for `/api/cv/sections` responses in tests. Made-up content only. */

const box = { x0: 0, y0: 0, x1: 0, y1: 0 }

export const line = (text: string, page = 1) => ({ page, text, bbox: box })

export function section(
  kind: SectionKind,
  heading: string,
  lines: string[] = [],
  standardHeading = true,
): Section {
  return {
    kind,
    heading: line(heading),
    standardHeading,
    blocks: lines.length > 0 ? [{ lines: lines.map((text) => line(text)) }] : [],
  }
}

const feedback = (title: string) => ({ title, why: `Why: ${title}.`, fix: `Fix: ${title}.` })

export const suggest = {
  addSection: (kind: SectionKind, severity: Severity = 'warning'): SectionSuggestion => ({
    type: 'add_section',
    kind,
    importance: severity === 'critical' ? 'required' : 'recommended',
    ruleId: `missing_section.${kind}`,
    severity,
    ...feedback(`Add a ${kind} section`),
  }),
  addContact: (field: ContactField, severity: Severity = 'warning'): SectionSuggestion => ({
    type: 'add_contact_field',
    field,
    importance: severity === 'critical' ? 'required' : 'recommended',
    ruleId: `missing_contact.${field}`,
    severity,
    ...feedback(`Add your ${field}`),
  }),
  rename: (heading: string, page = 1): SectionSuggestion => ({
    type: 'rename_heading',
    heading,
    page,
    ruleId: 'non_standard_heading',
    severity: 'warning',
    ...feedback(`Rename “${heading}”`),
  }),
  remove: (text: string, page = 1, severity: Severity = 'warning'): SectionSuggestion => ({
    type: 'remove_content',
    text,
    page,
    ruleId: 'unwanted.date_of_birth',
    severity,
    ...feedback('Leave out your date of birth'),
  }),
}

export const emptyChecklist: Checklist = { sections: [], contactFields: [] }

export function cvSections(overrides: Partial<CvSections> = {}): CvSections {
  return {
    rulesetVersion: 3,
    language: 'en',
    header: [{ lines: [line('Jane Example'), line('jane@example.com')] }],
    sections: [section('experience', 'Experience', ['Engineer | Acme | 2022 - 2024'])],
    checklist: emptyChecklist,
    suggestions: [],
    ...overrides,
  }
}
