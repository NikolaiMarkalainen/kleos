import type { ReactNode } from 'react'
import { cn } from '../utils/cn'
import { severityStyle, type Severity } from './severity'

type FindingItemProps = {
  severity: Severity
  /** The severity in words, e.g. "Critical". */
  severityLabel: string
  /** What is wrong, in one line. */
  title: ReactNode
  /** Why it matters and how to fix it. */
  children?: ReactNode
  /** Where it is (e.g. "page 1"), shown on the right. */
  location?: ReactNode
  /** Show the finding as fixed: green check and `fixedLabel` instead of the location. */
  fixed?: boolean
  fixedLabel?: string
}

const colorTransition = 'transition-colors duration-500 motion-reduce:transition-none'

/**
 * One audit finding as a list item: colored edge, shape icon, severity label, title,
 * optional explanation and location. Put it inside a `<ul>`.
 */
export function FindingItem({
  severity,
  severityLabel,
  title,
  children,
  location,
  fixed = false,
  fixedLabel,
}: FindingItemProps) {
  const style = severityStyle[severity]
  return (
    <li
      className={cn(
        'flex gap-3 border-l-2 py-3 pl-3 text-sm',
        colorTransition,
        fixed ? 'border-signal/40' : style.edge,
      )}
    >
      <span
        aria-hidden="true"
        className={cn('w-4 shrink-0 text-center', colorTransition, fixed ? 'text-signal' : style.text)}
      >
        {fixed ? '✓' : style.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'inline-block rounded-sm px-1.5 py-0.5 font-mono text-xs tracking-wider uppercase',
            // Keeps its severity color after a fix, so you still see what was fixed.
            style.chip,
          )}
        >
          {severityLabel}
        </span>
        <span className={cn('mt-1 block', colorTransition, fixed ? 'text-ink-400' : 'text-ink-50')}>
          {title}
        </span>
        {children && <span className="mt-2 block space-y-1 text-ink-200">{children}</span>}
      </span>
      {(fixed || location) && (
        <span className="shrink-0 font-mono text-xs">
          {fixed ? (
            <span className="text-signal">{fixedLabel}</span>
          ) : (
            <span className="text-ink-400">{location}</span>
          )}
        </span>
      )}
    </li>
  )
}
