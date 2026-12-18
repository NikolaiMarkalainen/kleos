/**
 * Joins class names, skipping falsy values, so classes can be added conditionally:
 * `cn('base', isActive && 'font-bold', className)`.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}
