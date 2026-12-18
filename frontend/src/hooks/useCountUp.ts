import { useEffect, useState } from 'react'
import { easeOutCubic, interpolate } from '../utils/easing'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type CountUpOptions = {
  /** How long the count takes, in milliseconds. */
  duration?: number
  /** How long to wait before starting, in milliseconds. */
  delay?: number
}

type CountUpState = {
  /** The current whole number, from `from` to `to`. */
  value: number
  /** True once the count has reached `to`. */
  done: boolean
}

/**
 * Counts a whole number from `from` to `to` with an ease-out curve, once, on mount.
 * When the user prefers reduced motion it skips straight to `to`.
 */
export function useCountUp(
  from: number,
  to: number,
  { duration = 1500, delay = 0 }: CountUpOptions = {},
): CountUpState {
  const reduceMotion = usePrefersReducedMotion()
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (reduceMotion) return

    let frame = 0
    let start: number | null = null

    function tick(now: number) {
      start ??= now
      const elapsed = now - start
      const next = duration > 0 ? Math.min(elapsed / duration, 1) : 1
      setProgress(next)
      if (next < 1) frame = requestAnimationFrame(tick)
    }

    const timer = setTimeout(() => {
      frame = requestAnimationFrame(tick)
    }, delay)

    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [reduceMotion, duration, delay])

  const finalProgress = reduceMotion ? 1 : progress
  return {
    value: Math.round(interpolate(from, to, easeOutCubic(finalProgress))),
    done: finalProgress >= 1,
  }
}
