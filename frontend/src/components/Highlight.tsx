import type { ReactNode } from 'react'
import { cn } from '../utils/cn'

type HighlightProps = {
  /** `signal` for the promise or benefit, `critical` for the problem. */
  tone?: 'signal' | 'critical'
  children?: ReactNode
}

const toneClasses = {
  signal: 'text-signal',
  critical: 'text-critical',
} as const

/**
 * Colors a few key words inside a sentence. Use inside i18next `<Trans>` so translators
 * choose which words stand out, e.g. `"in front of <hl>a person</hl>"`.
 */
export function Highlight({ tone = 'signal', children }: HighlightProps) {
  return <em className={cn('not-italic', toneClasses[tone])}>{children}</em>
}
