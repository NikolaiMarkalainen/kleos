import type { CvSections } from '../../types/cv'
import { readSessionJson, removeSessionJson, writeSessionJson } from '../../utils/sessionJson'

/** The latest checked resume, kept in this browser tab so the editor page can open it. */
export type LastReport = {
  /** Changes with every upload, so the editor knows when to start a fresh draft. */
  id: string
  fileName: string
  result: CvSections
}

const KEY = 'kleos:last-report'
/** 2: the response gained `language`, `checklist` and backend-written findings. */
const VERSION = 2

/** Whether a stored value has the shape this version of the app reads. */
function isLastReport(value: unknown): value is LastReport {
  if (typeof value !== 'object' || value === null) return false
  const { id, fileName, result } = value as Partial<LastReport>
  return (
    typeof id === 'string' &&
    typeof fileName === 'string' &&
    typeof result === 'object' &&
    result !== null &&
    Array.isArray(result.header) &&
    Array.isArray(result.sections) &&
    Array.isArray(result.suggestions) &&
    typeof result.checklist === 'object' &&
    result.checklist !== null &&
    Array.isArray(result.checklist.sections) &&
    Array.isArray(result.checklist.contactFields)
  )
}

/**
 * The report saved in this tab, or null. A report saved by an older version of the app
 * is ignored rather than shown, since its shape may not match what the screens read.
 */
export function loadLastReport() {
  const stored = readSessionJson<unknown>(KEY, VERSION)
  return isLastReport(stored) ? stored : null
}

export function saveLastReport(fileName: string, result: CvSections): LastReport {
  const report = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, fileName, result }
  writeSessionJson(KEY, VERSION, report)
  return report
}

/** Forgets the saved report. */
export function clearLastReport() {
  removeSessionJson(KEY)
}
