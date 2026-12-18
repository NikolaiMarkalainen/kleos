import type { Improvement } from '../types/improve'

/** A made-up `/api/cv/improve` answer for the organized sample resume ("Jane Example"). */
export function improvement(overrides: Partial<Improvement> = {}): Improvement {
  return {
    language: 'en',
    proposals: [
      {
        id: 'p1',
        path: 'summary',
        original: null,
        proposed: 'Software engineer with TypeScript, React and Rust.',
        reason: 'A short summary tells recruiters who you are.',
        basedOn: ['experience[0]', 'skills'],
      },
      {
        id: 'p2',
        path: 'experience[0].highlights[0]',
        original: 'I built the billing service',
        proposed: 'Built the billing service',
        reason: 'Starts with an action verb.',
        basedOn: ['experience[0].highlights[0]'],
      },
    ],
    questions: [
      { path: 'experience[0].highlights[0]', question: 'How many customers used the billing service?' },
      { path: 'skills', question: 'The job asks for Kubernetes. Have you used it?' },
    ],
    rejected: [{ path: 'experience[0].highlights[1]', proposed: 'Led 40 engineers on AWS' }],
    jobMatch: {
      score: 57,
      requiredFound: 2,
      requiredTotal: 3,
      preferredFound: 0,
      preferredTotal: 1,
      keywords: [
        { term: 'TypeScript', kind: 'hard_skill', importance: 'required', found: true, matchedAs: null, foundIn: ['skills[0]'] },
        { term: 'PostgreSQL', kind: 'hard_skill', importance: 'required', found: true, matchedAs: 'Postgres', foundIn: ['skills[3]'] },
        { term: 'Kubernetes', kind: 'hard_skill', importance: 'required', found: false, matchedAs: null, foundIn: [] },
        { term: 'GraphQL', kind: 'hard_skill', importance: 'preferred', found: false, matchedAs: null, foundIn: [] },
      ],
    },
    usage: { task: 'cv_improve', model: 'test', inputTokens: 1, outputTokens: 1 },
    ...overrides,
  }
}
