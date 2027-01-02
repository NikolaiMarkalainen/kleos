import type { ContactField, SectionSuggestion } from '../../types/cv'
import type { JobKeyword } from '../../types/improve'
import { draftText, hasTerm } from './content'
import { isSuggestionResolved, standardKinds, type ResumeDraft, type StandardKind } from './draft'

/** What the report says the resume lacks and the draft still doesn't have. */
export type MissingParts = { sections: StandardKind[]; contact: ContactField[] }

export function missingParts(
  draft: ResumeDraft,
  suggestions: readonly SectionSuggestion[],
): MissingParts {
  // The report is about the original, not its translation.
  const open = draft.translation ? [] : suggestions.filter((s) => !isSuggestionResolved(draft, s))
  const kinds = new Set(open.flatMap((s) => (s.type === 'add_section' ? [s.kind] : [])))
  return {
    sections: standardKinds.filter((kind) => kinds.has(kind)),
    contact: open.flatMap((s) => (s.type === 'add_contact_field' ? [s.field] : [])),
  }
}

/** Skills the job ad names that are nowhere in the resume, required ones first. */
export function missingSkills(draft: ResumeDraft): JobKeyword[] {
  const text = draftText(draft)
  const missing = (draft.review?.jobMatch?.keywords ?? []).filter(
    (k) => k.kind === 'hard_skill' && !k.found && !hasTerm(text, k.term),
  )
  return [
    ...missing.filter((k) => k.importance === 'required'),
    ...missing.filter((k) => k.importance === 'preferred'),
  ]
}
