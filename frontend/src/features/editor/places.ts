import { createContext, useContext } from 'react'
import type { ResumeDraft } from './draft'
import {
  HEADER_FIELD_ID,
  JOB_AD_FIELD_ID,
  jumpTo,
  LETTER_HEADING_ID,
  PREVIEW_HEADING_ID,
  REVIEW_HEADING_ID,
} from './fields'

/** The editor's tabs. */
export const editorTabs = ['edit', 'tailor', 'letter', 'copy'] as const
export type EditorTab = (typeof editorTabs)[number]

/** A part of the resume that can be opened to edit it. */
export type Part =
  | { type: 'header' }
  /** A section, or one of its entries. */
  | { type: 'section'; sectionId: string; entryId?: string }

/** Where the user is: a tab, and in the edit tab the part whose fields are open. */
export type Place = { tab: EditorTab; part: Part | null }

/** Where the field `id` is shown; `null` when no part of the draft has it. */
export function placeOf(draft: ResumeDraft, id: string): Place | null {
  if (id === JOB_AD_FIELD_ID || id === REVIEW_HEADING_ID) return { tab: 'tailor', part: null }
  if (id === LETTER_HEADING_ID) return { tab: 'letter', part: null }
  if (id === PREVIEW_HEADING_ID) return { tab: 'edit', part: null }
  if (id === HEADER_FIELD_ID) return { tab: 'edit', part: { type: 'header' } }
  for (const section of draft.sections) {
    const entry = section.entries?.find((e) => id.startsWith(`${e.id}-`))
    if (entry) {
      return { tab: 'edit', part: { type: 'section', sectionId: section.id, entryId: entry.id } }
    }
    if (id.startsWith(`${section.id}-`)) {
      return { tab: 'edit', part: { type: 'section', sectionId: section.id } }
    }
  }
  return null
}

/** `part` as far as it is still in the draft: its entry or section may have been removed. */
export function existingPart(draft: ResumeDraft, part: Part | null): Part | null {
  if (part?.type !== 'section') return part
  const section = draft.sections.find((s) => s.id === part.sectionId)
  if (!section) return null
  return section.entries?.some((e) => e.id === part.entryId)
    ? part
    : { type: 'section', sectionId: section.id }
}

export function samePart(a: Part | null, b: Part | null) {
  if (a?.type !== 'section' || b?.type !== 'section') return a?.type === b?.type
  return a.sectionId === b.sectionId && a.entryId === b.entryId
}

/** Opens the place a field is in, then goes to it, selecting `text` when given. */
export type GoTo = (id: string, text?: string) => void

export const GoToContext = createContext<GoTo>(jumpTo)

export function useGoTo() {
  return useContext(GoToContext)
}
