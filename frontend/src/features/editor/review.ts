import type { ImproveAnswer, Improvement, JobMatch } from '../../types/improve'
import { bulletLines, type ContentTarget } from './content'
import { draftReducer, type DraftAction, type ResumeDraft } from './draft'
import { headingName } from './language'
import { keepApplication, versionReducer, type VersionAction } from './versions'

export type ReviewStatus = 'open' | 'accepted' | 'rejected'

/** One proposed rewrite, with where it goes in the draft and what the user decided. */
export type ReviewItem = {
  id: string
  path: string
  original: string | null
  proposed: string
  reason: string
  target: ContentTarget | null
  status: ReviewStatus
  /** The text that was put in on accepting (the proposal, or the user's edit of it). */
  applied?: string
}

export type ReviewQuestion = { path: string; question: string; target: ContentTarget | null }

/** A question with what the user typed as its answer. */
export type DraftAnswer = ReviewQuestion & { answer: string }

/** The latest answer from the improve step. */
export type TailorReview = {
  /** The job ad it was tailored to, if any. */
  jobAd: string | null
  jobMatch: JobMatch | null
  items: ReviewItem[]
  questions: ReviewQuestion[]
  /** How many proposals the server held back because they added facts. */
  heldBack: number
}

export type ReviewAction =
  | { type: 'jobAd'; text: string }
  | { type: 'review'; review: TailorReview }
  /** What the user typed under a question. */
  | { type: 'answer'; question: ReviewQuestion; text: string }
  /** Accept a proposal, as proposed or as the user edited it. */
  | { type: 'accept'; id: string; text: string }
  /** Accept every undecided proposal that still fits, as proposed. */
  | { type: 'acceptAll' }
  | { type: 'reject'; id: string }
  /** Back to undecided; an accepted proposal's original text is put back. */
  | { type: 'undoReview'; id: string }

export type EditorAction = DraftAction | ReviewAction | VersionAction

/** The improve answer as a review, each proposal tied to its place in the draft. */
export function reviewFrom(
  improvement: Improvement,
  targets: Map<string, ContentTarget>,
  jobAd: string | null,
): TailorReview {
  return {
    jobAd,
    jobMatch: improvement.jobMatch,
    items: improvement.proposals.map((p) => ({
      id: p.id,
      path: p.path,
      original: p.original,
      proposed: p.proposed,
      reason: p.reason,
      target: targets.get(p.path) ?? null,
      status: 'open',
    })),
    questions: improvement.questions.map((q) => ({
      ...q,
      target: targets.get(q.path) ?? null,
    })),
    heldBack: improvement.rejected.length,
  }
}

/** The latest questions, then earlier ones the user has answered; each with its answer. */
export function questionsWithAnswers(draft: ResumeDraft): DraftAnswer[] {
  const answers = draft.answers ?? []
  const asked = (draft.review?.questions ?? []).map((q) => ({
    ...q,
    answer: answers.find((a) => a.question === q.question)?.answer ?? '',
  }))
  const earlier = answers.filter(
    (a) => a.answer.trim() && !asked.some((q) => q.question === a.question),
  )
  return [...asked, ...earlier]
}

/**
 * The answers to send, each at the path its job or project has in the `content` sent with
 * it. Answers about an entry that has been removed are left out.
 */
export function answersToSend(
  draft: ResumeDraft,
  targets: Map<string, ContentTarget>,
): ImproveAnswer[] {
  return (draft.answers ?? []).flatMap(({ path, question, target, answer }) => {
    const text = answer.trim()
    if (!text) return []
    if (target?.type !== 'bullet') return [{ path, question, answer: text }]
    const entry = [...targets].find(
      ([entryPath, t]) =>
        t.type === 'bullet' && t.entryId === target.entryId && !entryPath.includes('.'),
    )
    return entry ? [{ path: entry[0], question, answer: text }] : []
  })
}

const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim()

/**
 * Replaces `from` with `to` at `target` (`null` = nothing there). Returns `null` when the
 * text there is no longer `from`, because the user changed it since.
 */
export function replaceText(
  draft: ResumeDraft,
  target: ContentTarget,
  from: string | null,
  to: string | null,
): ResumeDraft | null {
  switch (target.type) {
    case 'headline': {
      const lines = draft.header.split('\n')
      if (from === null) {
        if (to === null) return draft
        lines.splice(1, 0, to)
      } else {
        const index = lines.findIndex((line) => same(line, from))
        if (index === -1) return null
        if (to === null) lines.splice(index, 1)
        else lines[index] = to
      }
      const { headline: _old, ...rest } = draft
      return { ...rest, header: lines.join('\n'), ...(to ? { headline: to } : {}) }
    }
    case 'summary': {
      let next = draft
      let section = next.sections.find((s) => s.kind === 'summary' && !s.entries)
      const now = section ? bulletLines(section.body).join(' ') : ''
      if (from === null ? now !== '' : !same(now, from)) return null
      if (!section) {
        if (to === null) return draft
        next = draftReducer(next, {
          type: 'add',
          kind: 'summary',
          heading: headingName('summary', draft.language),
        })
        section = next.sections.find((s) => s.kind === 'summary' && !s.entries)
        if (!section) return null
      }
      return to === null
        ? draftReducer(next, { type: 'remove', id: section.id })
        : draftReducer(next, { type: 'body', id: section.id, text: to })
    }
    case 'bullet': {
      const section = draft.sections.find((s) => s.id === target.sectionId)
      const entry = section?.entries?.find((e) => e.id === target.entryId)
      if (!entry) return null
      const lines = entry.bullets.split('\n')
      let bullets: string
      if (from === null) {
        if (to === null) return draft
        bullets = [...lines.filter((l) => l.trim()), to].join('\n')
      } else {
        const index = lines.findIndex((line) => {
          const [text] = bulletLines(line)
          return text !== undefined && same(text, from)
        })
        if (index === -1) return null
        if (to === null) lines.splice(index, 1)
        else lines[index] = lines[index].replace(/^(\s*(?:[•\-–—*▪●◦·]\s+)?).*$/, `$1${to}`)
        bullets = lines.join('\n')
      }
      return draftReducer(draft, {
        type: 'entry',
        sectionId: target.sectionId,
        entryId: target.entryId,
        field: 'bullets',
        value: bullets,
      })
    }
    case 'section':
      return null
  }
}

/** Whether a proposal can still be applied: its original text is still where it was. */
export function canApply(draft: ResumeDraft, item: ReviewItem) {
  return item.target !== null && replaceText(draft, item.target, item.original, item.proposed) !== null
}

function setItem(draft: ResumeDraft, id: string, change: Partial<ReviewItem>): ResumeDraft {
  if (!draft.review) return draft
  return {
    ...draft,
    review: {
      ...draft.review,
      items: draft.review.items.map((item) => {
        if (item.id !== id) return item
        const next = { ...item, ...change }
        if (change.status === 'open') delete next.applied
        return next
      }),
    },
  }
}

/**
 * The draft with every undecided proposal accepted, as far as its original text is still
 * there, and the texts that were put in. `draft` itself is not changed.
 */
export function applyOpenProposals(draft: ResumeDraft): { draft: ResumeDraft; applied: string[] } {
  const applied: string[] = []
  let next = draft
  for (const item of draft.review?.items ?? []) {
    if (item.status !== 'open') continue
    const accepted = reviewReducer(next, { type: 'accept', id: item.id, text: item.proposed })
    if (accepted === next) continue
    next = accepted
    applied.push(item.proposed.trim())
  }
  return { draft: next, applied }
}

export function reviewReducer(draft: ResumeDraft, action: ReviewAction): ResumeDraft {
  switch (action.type) {
    case 'jobAd':
      return { ...draft, jobAd: action.text }
    case 'review':
      return { ...draft, review: action.review }
    case 'answer': {
      const others = (draft.answers ?? []).filter((a) => a.question !== action.question.question)
      const { path, question, target } = action.question
      return { ...draft, answers: [...others, { path, question, target, answer: action.text }] }
    }
    case 'accept': {
      const item = draft.review?.items.find((i) => i.id === action.id)
      const text = action.text.trim()
      if (!item?.target || item.status === 'accepted' || !text) return draft
      const next = replaceText(draft, item.target, item.original, text)
      return next ? setItem(next, item.id, { status: 'accepted', applied: text }) : draft
    }
    case 'acceptAll':
      return applyOpenProposals(draft).draft
    case 'reject':
      return setItem(draft, action.id, { status: 'rejected' })
    case 'undoReview': {
      const item = draft.review?.items.find((i) => i.id === action.id)
      if (!item) return draft
      if (item.status !== 'accepted' || !item.target || item.applied === undefined) {
        return setItem(draft, item.id, { status: 'open' })
      }
      const next = replaceText(draft, item.target, item.applied, item.original)
      // Edited since: leave the text alone, and only forget the decision.
      return setItem(next ?? draft, item.id, { status: 'open' })
    }
  }
}

const reviewTypes = new Set<string>(['jobAd', 'review', 'answer', 'accept', 'acceptAll', 'reject', 'undoReview'])

const versionTypes = new Set<string>(['addVersion', 'switchVersion', 'motivation', 'letters', 'letter'])

/** The editor's reducer: draft changes, review decisions, language versions and letters. */
export function editorReducer(draft: ResumeDraft, action: EditorAction): ResumeDraft {
  if (versionTypes.has(action.type)) return versionReducer(draft, action as VersionAction)
  if (reviewTypes.has(action.type)) return reviewReducer(draft, action as ReviewAction)
  const next = draftReducer(draft, action as DraftAction)
  return action.type === 'organize' || action.type === 'undoOrganize'
    ? keepApplication(draft, next)
    : next
}
