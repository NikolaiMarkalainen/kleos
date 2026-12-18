import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../utils/cn'

type PrimaryButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  children: ReactNode
  /** Show a trailing arrow, for actions that start a flow. */
  withArrow?: boolean
}

/** The screen's main action: solid signal-colored button, at least 48px tall. */
export function PrimaryButton({ children, withArrow = false, className, ...props }: PrimaryButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex min-h-12 items-center gap-2 rounded-md bg-signal px-6 text-base font-semibold text-ink-950 transition-colors hover:bg-signal-dim focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal motion-reduce:transition-none',
        className,
      )}
      {...props}
    >
      {children}
      {withArrow && <span aria-hidden="true">→</span>}
    </button>
  )
}
