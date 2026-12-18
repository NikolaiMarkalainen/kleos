import type { ResumeDraft } from './draft'
import { loadDraft, saveDraft } from './savedDraft'

const draft: ResumeDraft = {
  language: 'en',
  done: [],
  header: 'Jane Example',
  sections: [
    {
      id: 'a',
      kind: 'skills',
      heading: 'Skills',
      namedByKind: true,
      standardHeading: true,
      body: 'Rust',
    },
  ],
}

describe('savedDraft', () => {
  afterEach(() => window.sessionStorage.clear())

  it('returns the draft only for the report it was made from', () => {
    saveDraft('report-1', draft)
    expect(loadDraft('report-1')).toEqual(draft)
    expect(loadDraft('report-2')).toBeNull()
  })
})
