import { useCallback, useEffect, useState } from 'react'
import { easeOutCubic, interpolate } from '../utils/easing'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type CountUpOptions = {
  /** How long the count takes, in milliseconds. */
  duration?: number
  /** How long to wait before the first count starts, in milliseconds. */
  delay?: number
  /** How long to wait before a replayed count starts. Defaults to `delay`. */
  replayDelay?: number
}

type CountUpState = {
  /** The current whole number, from `from` to `to`. */
  value: number
  /** True once the count has reached `to`. */
  done: boolean
  /** Jump back to `from` and count up again. Does nothing when the user prefers reduced motion. */
  replay: () => void
}

/**
 * Counts a whole number from `from` to `to` with an ease-out curve, on mount and on each `replay()`.
 * When the user prefers reduced motion it skips straight to `to`.
 */
export function useCountUp(
  from: number,
  to: number,
  { duration = 1500, delay = 0, replayDelay = delay }: CountUpOptions = {},
): CountUpState {
  const reduceMotion = usePrefersReducedMotion()
  const [progress, setProgress] = useState(0)
  const [run, setRun] = useState(0)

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

    const timer = setTimeout(
      () => {
        frame = requestAnimationFrame(tick)
      },
      run === 0 ? delay : replayDelay,
    )

    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [reduceMotion, duration, delay, replayDelay, run])

  const replay = useCallback(() => {
    if (reduceMotion) return
    setProgress(0)
    setRun((count) => count + 1)
  }, [reduceMotion])

  const finalProgress = reduceMotion ? 1 : progress
  return {
    value: Math.round(interpolate(from, to, easeOutCubic(finalProgress))),
    done: finalProgress >= 1,
    replay,
  }
}
