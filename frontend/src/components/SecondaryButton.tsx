import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { cn } from '../utils/cn'

type SecondaryButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  children: ReactNode
  ref?: Ref<HTMLButtonElement>
}

/** A quieter outlined button for actions next to the main one. At least 44px tall. */
export function SecondaryButton({ children, className, ...props }: SecondaryButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-ink-700 px-4 text-sm font-medium text-ink-50 transition-colors hover:border-ink-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-ink-700 motion-reduce:transition-none',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
