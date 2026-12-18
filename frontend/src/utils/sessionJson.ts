/**
 * JSON in `sessionStorage`: kept for this browser tab only, gone when it closes.
 * Every call fails quietly (storage off, full, or holding something unreadable),
 * since losing it only costs convenience.
 */
export function readSessionJson<T>(key: string, version: number): T | null {
  try {
    const raw = window.sessionStorage.getItem(key)
    if (raw === null) return null
    const stored = JSON.parse(raw) as { version?: unknown; value?: T }
    // Data written by an older version of the app may not fit: ignore it.
    return stored.version === version && stored.value !== undefined ? stored.value : null
  } catch {
    return null
  }
}

export function writeSessionJson(key: string, version: number, value: unknown) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ version, value }))
  } catch {
    // Storage is off or full: the app keeps working without it.
  }
}

export function removeSessionJson(key: string) {
  try {
    window.sessionStorage.removeItem(key)
  } catch {
    // As above.
  }
}
