import type { CvSections, Section } from '../../types/cv'
import {
  draftFromSections,
  draftReducer,
  canCheck,
  canCheckEntryFinding,
  isEntryFindingResolved,
  isSuggestionResolved,
  previewBlocks,
  type EntryField,
  type EntryFinding,
  type ResumeDraft,
} from './draft'
import { headingNames } from './language'
import { emptyChecklist, suggest } from '../../test/cvFixtures'
import { suggestionKey } from '../upload/findings'

const box = { x0: 0, y0: 0, x1: 0, y1: 0 }
const line = (text: string) => ({ page: 1, text, bbox: box })

function section(kind: Section['kind'], heading: string, lines: string[][], standard = true) {
  return {
    kind,
    heading: line(heading),
    standardHeading: standard,
    blocks: lines.map((block) => ({ lines: block.map(line) })),
  }
}

const cv: CvSections = {
  rulesetVersion: 1,
  header: [{ lines: [line('Jane Example'), line('jane@example.com')] }],
  sections: [
    section('experience', 'WORK EXPERIENCE', [
      ['Engineer | Acme | 2022 - 2024', '• Built things'],
      ['Intern | Beta | 2021'],
    ]),
    section('other', 'MY JOURNEY', [['Hiked a lot']], false),
    section('skills', 'Skills', [['Rust, React']]),
  ],
  language: 'en',
  checklist: emptyChecklist,
  suggestions: [],
}

const headings = (draft: ResumeDraft) => draft.sections.map((s) => s.heading)

describe('draftFromSections', () => {
  it('keeps every line as written, blocks separated by a blank line', () => {
    const draft = draftFromSections(cv, 'en')
    expect(draft.header).toBe('Jane Example\njane@example.com')
    expect(headings(draft)).toEqual(['WORK EXPERIENCE', 'MY JOURNEY', 'Skills'])
    expect(draft.sections[0].body).toBe(
      'Engineer | Acme | 2022 - 2024\n• Built things\n\nIntern | Beta | 2021',
    )
    expect(draft.sections[1]).toMatchObject({
      standardHeading: false,
      source: { heading: 'MY JOURNEY', kind: 'other', standardHeading: false },
    })
  })

  it('gives each section a unique id', () => {
    const ids = draftFromSections(cv, 'en').sections.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('draftReducer', () => {
  it('adds a section where it usually goes', () => {
    const draft = draftFromSections(cv, 'en')
    const withSummary = draftReducer(draft, { type: 'add', kind: 'summary', heading: 'Summary' })
    expect(headings(withSummary)[0]).toBe('Summary')
    const withEducation = draftReducer(draft, {
      type: 'add',
      kind: 'education',
      heading: 'Education',
    })
    expect(headings(withEducation)).toEqual(['WORK EXPERIENCE', 'Education', 'MY JOURNEY', 'Skills'])
  })

  it('moves sections and ignores moves past either end', () => {
    const draft = draftFromSections(cv, 'en')
    const [first, , last] = draft.sections
    expect(headings(draftReducer(draft, { type: 'move', id: first.id, by: 1 }))).toEqual([
      'MY JOURNEY',
      'WORK EXPERIENCE',
      'Skills',
    ])
    expect(draftReducer(draft, { type: 'move', id: first.id, by: -1 })).toBe(draft)
    expect(draftReducer(draft, { type: 'move', id: last.id, by: 1 })).toBe(draft)
  })

  it('edits text and removes sections', () => {
    const draft = draftFromSections(cv, 'en')
    const id = draft.sections[2].id
    const edited = draftReducer(draft, { type: 'body', id, text: 'Rust' })
    expect(edited.sections[2].body).toBe('Rust')
    expect(headings(draftReducer(edited, { type: 'remove', id }))).toEqual([
      'WORK EXPERIENCE',
      'MY JOURNEY',
    ])
  })

  it('switches standard headings to another language and keeps unusual ones', () => {
    const draft = draftReducer(draftFromSections(cv, 'en'), {
      type: 'add',
      kind: 'education',
      heading: 'Education',
    })
    const names = headingNames('fi')
    const finnish = draftReducer(draft, { type: 'language', language: 'fi', names })
    expect(finnish.language).toBe('fi')
    // The PDF's recognized "WORK EXPERIENCE" and the added Education switch; MY JOURNEY stays.
    expect(headings(finnish)).toEqual(['Työkokemus', 'Koulutus', 'MY JOURNEY', 'Osaaminen'])
    expect(finnish.sections[0].body).toBe(draft.sections[0].body)

    const english = draftReducer(finnish, {
      type: 'language',
      language: 'en',
      names: headingNames('en'),
    })
    expect(headings(english)).toEqual(['Experience', 'Education', 'MY JOURNEY', 'Skills'])

    // The PDF's own wording can still be restored.
    const restored = draftReducer(english, { type: 'restoreHeading', id: english.sections[0].id })
    expect(restored.sections[0].heading).toBe('WORK EXPERIENCE')
  })

  it('adds and removes the photo', () => {
    const draft = draftFromSections(cv, 'en')
    expect(draft.photo).toBeUndefined()
    const withPhoto = draftReducer(draft, { type: 'photo', dataUrl: 'data:image/jpeg;base64,AA' })
    expect(withPhoto.photo).toBe('data:image/jpeg;base64,AA')
    expect(draftReducer(withPhoto, { type: 'photo', dataUrl: null })).toEqual(draft)
  })

  it('puts a removed section back where it was', () => {
    const draft = draftFromSections(cv, 'en')
    const removed = draft.sections[1]
    const without = draftReducer(draft, { type: 'remove', id: removed.id })
    expect(draftReducer(without, { type: 'insert', section: removed, index: 1 })).toEqual(draft)
  })

  it('renames to a standard heading and can restore the original', () => {
    const draft = draftFromSections(cv, 'en')
    const id = draft.sections[1].id
    const renamed = draftReducer(draft, {
      type: 'heading',
      id,
      kind: 'projects',
      heading: 'Projects',
    })
    expect(renamed.sections[1]).toMatchObject({
      kind: 'projects',
      heading: 'Projects',
      standardHeading: true,
    })
    const restored = draftReducer(renamed, { type: 'restoreHeading', id })
    expect(restored.sections[1]).toMatchObject({
      kind: 'other',
      heading: 'MY JOURNEY',
      standardHeading: false,
    })
  })
})

describe('isSuggestionResolved', () => {
  it('resolves a missing section once one of that kind exists', () => {
    const draft = draftFromSections(cv, 'en')
    const suggestion = suggest.addSection('education')
    expect(isSuggestionResolved(draft, suggestion)).toBe(false)
    const added = draftReducer(draft, { type: 'add', kind: 'education', heading: 'Education' })
    expect(isSuggestionResolved(added, suggestion)).toBe(true)
  })

  it('resolves an unrecognized heading once it is renamed or removed', () => {
    const draft = draftFromSections(cv, 'en')
    const id = draft.sections[1].id
    const suggestion = suggest.rename('MY JOURNEY')
    expect(isSuggestionResolved(draft, suggestion)).toBe(false)
    const renamed = draftReducer(draft, { type: 'heading', id, kind: 'projects', heading: 'Projects' })
    expect(isSuggestionResolved(renamed, suggestion)).toBe(true)
    expect(isSuggestionResolved(draftReducer(draft, { type: 'remove', id }), suggestion)).toBe(true)
  })
})

describe('previewBlocks', () => {
  it('groups lines, turns bullets into lists and splits on blank lines', () => {
    expect(
      previewBlocks('Engineer | Acme\n• Built things\n- Shipped more\n\n  \nIntern | Beta\nSummer'),
    ).toEqual([
      { type: 'lines', lines: ['Engineer | Acme'] },
      { type: 'list', items: ['Built things', 'Shipped more'] },
      { type: 'lines', lines: ['Intern | Beta', 'Summer'] },
    ])
  })

  it('returns nothing for empty text', () => {
    expect(previewBlocks('  \n\n')).toEqual([])
  })
})

describe('isSuggestionResolved: contact details and unwanted lines', () => {
  it('finds email, phone, LinkedIn and website in the contact lines only', () => {
    const draft = draftFromSections(cv, 'en')
    const withHeader = (header: string) => draftReducer(draft, { type: 'header', text: header })
    const resolved = (header: string, field: Parameters<typeof suggest.addContact>[0]) =>
      isSuggestionResolved(withHeader(header), suggest.addContact(field))

    expect(resolved('Jane\njane@example.com', 'email')).toBe(true)
    expect(resolved('Jane', 'email')).toBe(false)
    expect(resolved('Jane\n+358 40 123 4567', 'phone')).toBe(true)
    expect(resolved('Jane\nBorn 2020', 'phone')).toBe(false)
    expect(resolved('Jane\nlinkedin.com/in/jane-example', 'linkedin')).toBe(true)
    expect(resolved('Jane\njane.example.dev', 'website')).toBe(true)
    expect(resolved('Jane\nhttps://www.example.com/work', 'website')).toBe(true)
    // An e-mail domain or a LinkedIn link is not a website.
    expect(resolved('Jane\njane@example.com\nlinkedin.com/in/jane', 'website')).toBe(false)
  })

  it('needs the user to mark a location done, and can undo that', () => {
    const draft = draftFromSections(cv, 'en')
    const location = suggest.addContact('location')
    expect(canCheck(location)).toBe(false)
    expect(canCheck(suggest.addContact('email'))).toBe(true)
    expect(isSuggestionResolved(draft, location)).toBe(false)

    const key = suggestionKey(location)
    const done = draftReducer(draft, { type: 'done', key, done: true })
    expect(isSuggestionResolved(done, location)).toBe(true)
    expect(isSuggestionResolved(draftReducer(done, { type: 'done', key, done: false }), location)).toBe(
      false,
    )
  })

  it('resolves an unwanted line once it is gone from the text', () => {
    const draft = draftReducer(draftFromSections(cv, 'en'), {
      type: 'header',
      text: 'Jane Example\nDate of birth: 1 Jan 1990',
    })
    const birthDate = suggest.remove('Date of birth: 1 Jan 1990')
    expect(isSuggestionResolved(draft, birthDate)).toBe(false)
    const cleaned = draftReducer(draft, { type: 'header', text: 'Jane Example' })
    expect(isSuggestionResolved(cleaned, birthDate)).toBe(true)
  })
})

describe('entries', () => {
  function organized() {
    const before = draftReducer(draftFromSections(cv, 'en'), {
      type: 'photo',
      dataUrl: 'data:image/jpeg;base64,OLD',
    })
    const sectionId = 'experience-section'
    const after: ResumeDraft = {
      language: 'en',
      header: 'Jane Example',
      done: [],
      sections: [
        {
          id: sectionId,
          kind: 'experience',
          heading: 'Experience',
          namedByKind: true,
          standardHeading: true,
          body: '',
          entries: [
            { id: 'e1', title: 'Engineer', organization: 'Acme', location: '', start: '', end: '', bullets: 'I built it' },
            { id: 'e2', title: 'Intern', organization: 'Beta', location: '', start: '2021', end: '', bullets: '' },
          ],
        },
      ],
    }
    return { before, draft: draftReducer(before, { type: 'organize', draft: after }), sectionId }
  }

  const finding = (ruleId: string, extra: Partial<EntryFinding> = {}): EntryFinding => ({
    key: ruleId,
    ruleId,
    severity: 'warning',
    title: 't',
    why: 'w',
    fix: 'f',
    subject: null,
    sectionId: 'experience-section',
    entryId: 'e1',
    ...extra,
  })

  it('edits, adds, moves and removes entries', () => {
    const { draft, sectionId } = organized()
    const titles = (d: ResumeDraft) => d.sections[0].entries?.map((e) => e.title)
    const edited = draftReducer(draft, { type: 'entry', sectionId, entryId: 'e1', field: 'title', value: 'Lead' })
    expect(titles(edited)).toEqual(['Lead', 'Intern'])
    expect(titles(draftReducer(edited, { type: 'moveEntry', sectionId, entryId: 'e2', by: -1 }))).toEqual([
      'Intern',
      'Lead',
    ])
    expect(titles(draftReducer(edited, { type: 'removeEntry', sectionId, entryId: 'e1' }))).toEqual([
      'Intern',
    ])
    expect(titles(draftReducer(edited, { type: 'addEntry', sectionId }))).toEqual(['Lead', 'Intern', ''])
  })

  it('undoes organizing, keeping the photo chosen since', () => {
    const { before, draft } = organized()
    expect(draft.beforeOrganize?.sections).toEqual(before.sections)
    const newPhoto = draftReducer(draft, { type: 'photo', dataUrl: 'data:image/jpeg;base64,NEW' })
    const undone = draftReducer(newPhoto, { type: 'undoOrganize' })
    expect(undone.sections).toEqual(before.sections)
    expect(undone.photo).toBe('data:image/jpeg;base64,NEW')
    expect(undone.beforeOrganize).toBeUndefined()
  })

  it('resolves entry findings when the entry is fixed or removed', () => {
    const { draft, sectionId } = organized()
    const set = (field: EntryField, value: string, entryId = 'e1') =>
      draftReducer(draft, { type: 'entry', sectionId, entryId, field, value })

    const dates = finding('content.experience_missing_dates')
    expect(isEntryFindingResolved(draft, dates)).toBe(false)
    expect(isEntryFindingResolved(set('start', 'Jan 2020'), dates)).toBe(true)

    const title = finding('content.experience_missing_title', { entryId: 'e2' })
    expect(isEntryFindingResolved(set('title', '', 'e2'), title)).toBe(false)

    const highlights = finding('content.experience_no_highlights', { entryId: 'e2' })
    expect(isEntryFindingResolved(draft, highlights)).toBe(false)
    expect(isEntryFindingResolved(set('bullets', 'Shipped it', 'e2'), highlights)).toBe(true)

    const firstPerson = finding('content.first_person', { bullet: 'I built it' })
    expect(canCheckEntryFinding(firstPerson)).toBe(true)
    expect(isEntryFindingResolved(draft, firstPerson)).toBe(false)
    expect(isEntryFindingResolved(set('bullets', 'Built it'), firstPerson)).toBe(true)

    const removed = draftReducer(draft, { type: 'removeEntry', sectionId, entryId: 'e1' })
    expect(isEntryFindingResolved(removed, dates)).toBe(true)

    const unknown = finding('content.something_new')
    expect(canCheckEntryFinding(unknown)).toBe(false)
    expect(isEntryFindingResolved(draftReducer(draft, { type: 'done', key: unknown.key, done: true }), unknown)).toBe(true)
  })

  it('finds unwanted lines inside entries too', () => {
    const { draft, sectionId } = organized()
    const line = suggest.remove('I built it')
    expect(isSuggestionResolved(draft, line)).toBe(false)
    const fixed = draftReducer(draft, { type: 'entry', sectionId, entryId: 'e1', field: 'bullets', value: '' })
    expect(isSuggestionResolved(fixed, line)).toBe(true)
  })
})
