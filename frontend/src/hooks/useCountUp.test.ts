import { act, renderHook } from '@testing-library/react'
import { useCountUp } from './useCountUp'

function mockReducedMotion(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

describe('useCountUp', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('starts at the first number', () => {
    mockReducedMotion(false)
    const { result } = renderHook(() => useCountUp(54, 91, { duration: 1000, delay: 500 }))
    expect(result.current).toMatchObject({ value: 54, done: false })
  })

  it('waits for the delay, then counts up to the target', () => {
    mockReducedMotion(false)
    const { result } = renderHook(() => useCountUp(54, 91, { duration: 1000, delay: 500 }))

    act(() => vi.advanceTimersByTime(400))
    expect(result.current.value).toBe(54)

    act(() => vi.advanceTimersByTime(600))
    expect(result.current.value).toBeGreaterThan(54)
    expect(result.current.value).toBeLessThan(91)

    act(() => vi.advanceTimersByTime(1500))
    expect(result.current).toMatchObject({ value: 91, done: true })
  })

  it('jumps straight to the target when the user prefers reduced motion', () => {
    mockReducedMotion(true)
    const { result } = renderHook(() => useCountUp(54, 91, { duration: 1000, delay: 500 }))
    expect(result.current).toMatchObject({ value: 91, done: true })
  })

  it('replays from the start, using the replay delay', () => {
    mockReducedMotion(false)
    const { result } = renderHook(() =>
      useCountUp(54, 91, { duration: 1000, delay: 500, replayDelay: 100 }),
    )
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current).toMatchObject({ value: 91, done: true })

    act(() => result.current.replay())
    expect(result.current).toMatchObject({ value: 54, done: false })

    act(() => vi.advanceTimersByTime(1200))
    expect(result.current).toMatchObject({ value: 91, done: true })
  })

  it('ignores replay when the user prefers reduced motion', () => {
    mockReducedMotion(true)
    const { result } = renderHook(() => useCountUp(54, 91))
    act(() => result.current.replay())
    expect(result.current).toMatchObject({ value: 91, done: true })
  })
})
