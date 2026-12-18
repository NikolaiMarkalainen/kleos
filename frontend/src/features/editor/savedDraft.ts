import { readSessionJson, removeSessionJson, writeSessionJson } from '../../utils/sessionJson'
import type { ResumeDraft } from './draft'

/** The draft being edited, kept in this browser tab with the report it came from. */
const KEY = 'kleos:draft'
/** 5: review and job ad (4: entries; 3: `done`; 2: a language and `namedByKind`). */
const VERSION = 5

type SavedDraft = { reportId: string; draft: ResumeDraft }

/** The saved draft for `reportId`, or null if there is none or it belongs to another upload. */
export function loadDraft(reportId: string) {
  const saved = readSessionJson<SavedDraft>(KEY, VERSION)
  return saved?.reportId === reportId ? saved.draft : null
}

export function saveDraft(reportId: string, draft: ResumeDraft) {
  writeSessionJson(KEY, VERSION, { reportId, draft } satisfies SavedDraft)
}

/** Forgets the saved draft, edits and photo included. */
export function clearDraft() {
  removeSessionJson(KEY)
}
