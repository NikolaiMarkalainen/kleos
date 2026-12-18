import { useEffect, useState, type RefObject } from 'react'

/**
 * The content width of `ref`'s element in CSS pixels, kept up to date as it resizes.
 * 0 until measured, and where `ResizeObserver` is missing.
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])

  return width
}
