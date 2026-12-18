import { severityOrder, type Severity } from '../../components/severity'
import type { SectionKind, SectionSuggestion } from '../../types/cv'

/** A backend suggestion with the severity we show it at. */
export type Finding = { severity: Severity; suggestion: SectionSuggestion }

/**
 * How serious a missing section is. Without work experience most applicant tracking
 * systems rank a resume very low; a missing summary only costs some context.
 */
const missingSectionSeverity: Partial<Record<SectionKind, Severity>> = {
  experience: 'critical',
  education: 'warning',
  skills: 'warning',
}

/** Severity of one suggestion. Unrecognized headings are a warning: the content may be skipped. */
export function severityOf(suggestion: SectionSuggestion): Severity {
  if (suggestion.type === 'rename_heading') return 'warning'
  return missingSectionSeverity[suggestion.kind] ?? 'suggestion'
}

/** The suggestions as findings, most serious first; equal ones keep the server's order. */
export function toFindings(suggestions: readonly SectionSuggestion[]): Finding[] {
  return suggestions
    .map((suggestion) => ({ severity: severityOf(suggestion), suggestion }))
    .sort((a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity))
}

/** Count of findings per severity, every severity present (zero if none). */
export function countBySeverity(findings: readonly Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { critical: 0, warning: 0, suggestion: 0 }
  for (const { severity } of findings) counts[severity] += 1
  return counts
}
