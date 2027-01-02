import type { MouseEvent } from 'react'
import { Logo } from './Logo'

type HomeLinkProps = {
  /** Goes to the home page without reloading. */
  onHome: () => void
}

/** The logo as a link to the home page. Opening it in a new tab works as for any link. */
export function HomeLink({ onHome }: HomeLinkProps) {
  function handleClick(event: MouseEvent) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onHome()
  }

  return (
    <a
      href="/"
      onClick={handleClick}
      className="-mx-2 flex min-h-11 items-center rounded-sm px-2 focus-visible:outline-2 focus-visible:outline-signal"
    >
      <Logo />
    </a>
  )
}
