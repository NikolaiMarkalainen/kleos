/** Fast start, gentle finish. `t` is progress from 0 to 1 and is clamped to that range. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1)
  return 1 - (1 - clamped) ** 3
}

/** The value `t` of the way from `from` to `to` (`t` = 0 gives `from`, 1 gives `to`). */
export function interpolate(from: number, to: number, t: number): number {
  return from + (to - from) * t
}
