import type { Severity } from '../types/cv'

/** How urgent a finding is. Always shown with a shape and a text label, never by color alone. */
export type { Severity }

/** Most urgent first: the order findings are listed in. */
export const severityOrder: readonly Severity[] = ['critical', 'warning', 'suggestion']

/** Shape and Tailwind color classes for each severity. */
export const severityStyle: Record<
  Severity,
  { icon: string; text: string; chip: string; edge: string }
> = {
  critical: {
    icon: '▲',
    text: 'text-critical',
    chip: 'bg-critical/15 text-critical',
    edge: 'border-critical',
  },
  warning: {
    icon: '◆',
    text: 'text-warning',
    chip: 'bg-warning/15 text-warning',
    edge: 'border-warning',
  },
  suggestion: {
    icon: '○',
    text: 'text-suggestion',
    chip: 'bg-suggestion/15 text-suggestion',
    edge: 'border-suggestion',
  },
}
