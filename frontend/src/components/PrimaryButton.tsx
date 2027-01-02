import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../utils/cn'

type PrimaryButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode
  /** Show a trailing arrow, for actions that start a flow. */
  withArrow?: boolean
  /** `md` for page content, `sm` for tight spots like the navbar. Both stay at least 44px tall. */
  size?: 'md' | 'sm'
}

const sizeClasses = {
  md: 'min-h-12 px-6 text-base',
  sm: 'min-h-11 px-4 text-sm',
} as const

/** The screen's main action: a solid signal-colored button. */
export function PrimaryButton({
  children,
  withArrow = false,
  size = 'md',
  className,
  ...props
}: PrimaryButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center gap-2 rounded-md bg-signal font-semibold text-ink-950 transition-colors hover:bg-signal-dim focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-signal motion-reduce:transition-none',
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {children}
      {withArrow && <span aria-hidden="true">→</span>}
    </button>
  )
}
