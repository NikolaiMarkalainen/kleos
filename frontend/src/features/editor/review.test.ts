import { cvSections } from '../../test/cvFixtures'
import { extraction } from '../../test/extractFixtures'
import { improvement } from '../../test/improveFixtures'
import { contentFromDraft } from './content'
import { draftFromSections, type ResumeDraft } from './draft'
import { draftFromExtraction } from './organize'
import { canApply, editorReducer, reviewFrom } from './review'

function organized(): ResumeDraft {
  const base = draftFromSections(cvSections(), 'en')
  return draftFromExtraction(
    extraction({
      content: { ...extraction().content, headline: 'Software engineer' },
    }),
    base,
  )
}

function reviewed() {
  const draft = organized()
  const { targets } = contentFromDraft(draft)
  return editorReducer(draft, { type: 'review', review: reviewFrom(improvement(), targets, 'Job ad') })
}

const bullets = (draft: ResumeDraft) => draft.sections[0].entries?.[0].bullets
const summary = (draft: ResumeDraft) => draft.sections.find((s) => s.kind === 'summary')

describe('contentFromDraft', () => {
  it('sends the organized text back in the API shape, without contact details', () => {
    const { content, targets } = contentFromDraft(organized())
    expect(content.name).toBeNull()
    expect(content.contact).toEqual({ email: null, phone: null, location: null, linkedin: null, websites: [] })
    expect(content.headline).toBe('Software engineer')
    expect(content.experience[0]).toEqual({
      title: 'Software Engineer',
      employer: 'Example Corp',
      location: null,
      start: 'Jan 2022',
      end: 'Mar 2024',
      highlights: ['I built the billing service', 'Cut page load time by 35%'],
    })
    expect(content.skills).toEqual(['TypeScript', 'React', 'Rust'])
    expect(content.languages).toEqual([{ language: 'Finnish', level: 'native' }])
    expect(content.otherSections).toEqual([{ heading: 'MY JOURNEY', items: ['Hiked a lot'] }])
    expect(targets.get('experience[0].highlights[1]')).toMatchObject({ type: 'bullet' })
  })
})

describe('review', () => {
  it('ties proposals and questions to their place in the draft', () => {
    const review = reviewed().review!
    expect(review.items.map((i) => i.target?.type)).toEqual(['summary', 'bullet'])
    expect(review.questions.map((q) => q.target?.type)).toEqual(['bullet', 'section'])
    expect(review.jobAd).toBe('Job ad')
  })

  it('accepts a bullet rewrite in place, and undoes it', () => {
    const draft = reviewed()
    const accepted = editorReducer(draft, { type: 'accept', id: 'p2', text: 'Built the billing service' })
    expect(bullets(accepted)).toBe('Built the billing service\nCut page load time by 35%')
    expect(accepted.review?.items[1]).toMatchObject({ status: 'accepted', applied: 'Built the billing service' })

    const undone = editorReducer(accepted, { type: 'undoReview', id: 'p2' })
    expect(bullets(undone)).toBe(bullets(draft))
    expect(undone.review?.items[1].status).toBe('open')
  })

  it("accepts the user's own edit of a proposal", () => {
    const accepted = editorReducer(reviewed(), { type: 'accept', id: 'p2', text: 'Built billing for 3 shops' })
    expect(bullets(accepted)).toContain('Built billing for 3 shops')
  })

  it('adds a new summary, and removes it again on undo', () => {
    const draft = reviewed()
    expect(summary(draft)).toBeUndefined()
    const accepted = editorReducer(draft, {
      type: 'accept',
      id: 'p1',
      text: 'Software engineer with TypeScript, React and Rust.',
    })
    expect(summary(accepted)).toMatchObject({ heading: 'Summary', body: 'Software engineer with TypeScript, React and Rust.' })
    expect(accepted.sections[0].kind).toBe('summary')
    expect(summary(editorReducer(accepted, { type: 'undoReview', id: 'p1' }))).toBeUndefined()
  })

  it("won't apply a proposal once the user changed that text", () => {
    const draft = reviewed()
    const entry = draft.sections[0].entries![0]
    const edited = editorReducer(draft, {
      type: 'entry',
      sectionId: draft.sections[0].id,
      entryId: entry.id,
      field: 'bullets',
      value: 'Something else',
    })
    const item = edited.review!.items[1]
    expect(canApply(edited, item)).toBe(false)
    expect(editorReducer(edited, { type: 'accept', id: 'p2', text: item.proposed })).toBe(edited)
  })

  it('rejects and brings back a proposal without touching the text', () => {
    const draft = reviewed()
    const rejected = editorReducer(draft, { type: 'reject', id: 'p2' })
    expect(rejected.review?.items[1].status).toBe('rejected')
    expect(bullets(rejected)).toBe(bullets(draft))
    expect(editorReducer(rejected, { type: 'undoReview', id: 'p2' }).review?.items[1].status).toBe('open')
  })

  it('replaces the headline line in the header', () => {
    const draft = reviewed()
    const withHeadline = editorReducer(draft, {
      type: 'review',
      review: {
        ...draft.review!,
        items: [{ id: 'h', path: 'headline', original: 'Software engineer', proposed: 'Frontend engineer', reason: '', target: { type: 'headline' }, status: 'open' }],
      },
    })
    const accepted = editorReducer(withHeadline, { type: 'accept', id: 'h', text: 'Frontend engineer' })
    expect(accepted.header).toBe('Jane Example\nFrontend engineer\njane@example.com')
    expect(accepted.headline).toBe('Frontend engineer')
  })
})
