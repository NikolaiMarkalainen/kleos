import type { Extraction } from '../types/extract'

/** A made-up `/api/cv/extract` answer for the sample resume ("Jane Example"). */
export function extraction(overrides: Partial<Extraction> = {}): Extraction {
  return {
    rulesetVersion: 4,
    language: 'en',
    content: {
      name: 'Jane Example',
      headline: null,
      contact: {
        email: 'jane@example.com',
        phone: null,
        location: null,
        linkedin: null,
        websites: [],
      },
      summary: null,
      experience: [
        {
          title: 'Software Engineer',
          employer: 'Example Corp',
          location: null,
          start: 'Jan 2022',
          end: 'Mar 2024',
          highlights: ['I built the billing service', 'Cut page load time by 35%'],
        },
        {
          title: 'Junior Developer',
          employer: 'Sample Ltd',
          location: 'Helsinki',
          start: null,
          end: null,
          highlights: [],
        },
      ],
      education: [],
      skills: ['TypeScript', 'React', 'Rust'],
      languages: [{ language: 'Finnish', level: 'native' }],
      certifications: [],
      projects: [],
      otherSections: [{ heading: 'MY JOURNEY', items: ['Hiked a lot'] }],
    },
    removed: [{ path: 'experience[0].highlights[2]', value: 'Led a team of 50' }],
    findings: [
      {
        ruleId: 'content.experience_missing_dates',
        severity: 'warning',
        path: 'experience[1]',
        subject: 'Junior Developer',
        title: 'Add dates to this job',
        why: 'Recruiters check how long you stayed.',
        fix: 'Add the start and end month.',
      },
      {
        ruleId: 'content.first_person',
        severity: 'suggestion',
        path: 'experience[0].highlights[0]',
        subject: 'Software Engineer',
        title: 'Leave out "I"',
        why: 'Resumes are written without "I".',
        fix: 'Start with the verb: "Built the billing service".',
      },
    ],
    usage: { task: 'cv_extract', model: 'test', inputTokens: 1, outputTokens: 1 },
    ...overrides,
  }
}
