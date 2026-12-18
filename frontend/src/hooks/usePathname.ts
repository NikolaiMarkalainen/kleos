import { useSyncExternalStore } from 'react'

/** Fired on `window` after {@link navigate} changes the URL (the browser fires none for pushState). */
const NAVIGATE_EVENT = 'kleos:navigate'

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener(NAVIGATE_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(NAVIGATE_EVENT, onChange)
  }
}

const getPathname = () => window.location.pathname

/** Goes to `path` in this app without reloading the page; the browser's back button returns. */
export function navigate(path: string) {
  if (path === window.location.pathname + window.location.hash) return
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

/** The current URL path, updated on {@link navigate} and on the browser's back and forward. */
export function usePathname() {
  return useSyncExternalStore(subscribe, getPathname, () => '/')
}
