import type { SectionSuggestion, Severity } from '../../types/cv'

/**
 * Count of findings per severity, every severity present (zero if none).
 * Severity comes from the backend, which decides how serious each finding is.
 */
export function countBySeverity(
  suggestions: readonly SectionSuggestion[],
): Record<Severity, number> {
  const counts: Record<Severity, number> = { critical: 0, warning: 0, suggestion: 0 }
  for (const { severity } of suggestions) counts[severity] += 1
  return counts
}

/** Where on the resume a finding points, when it points at one place. */
export function pageOf(suggestion: SectionSuggestion): number | undefined {
  return suggestion.type === 'rename_heading' || suggestion.type === 'remove_content'
    ? suggestion.page
    : undefined
}

/**
 * A key that tells findings apart, even several from the same rule
 * (two unusual headings are both `non_standard_heading`).
 */
export function suggestionKey(suggestion: SectionSuggestion): string {
  switch (suggestion.type) {
    case 'add_section':
      return `${suggestion.ruleId}:${suggestion.kind}`
    case 'add_contact_field':
      return `${suggestion.ruleId}:${suggestion.field}`
    case 'rename_heading':
      return `${suggestion.ruleId}:${suggestion.page}:${suggestion.heading}`
    case 'remove_content':
      return `${suggestion.ruleId}:${suggestion.page}:${suggestion.text}`
  }
}
