import { act, renderHook } from '@testing-library/react'
import { useElementWidth } from './useElementWidth'

type Callback = (entries: { contentRect: { width: number } }[]) => void

describe('useElementWidth', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reports the width the observer measures, and stops observing on unmount', () => {
    let report: Callback = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: Callback) {
          report = callback
        }
        observe() {}
        disconnect = disconnect
      },
    )
    const ref = { current: document.createElement('div') }
    const { result, unmount } = renderHook(() => useElementWidth(ref))
    expect(result.current).toBe(0)

    act(() => report([{ contentRect: { width: 512 } }]))
    expect(result.current).toBe(512)

    unmount()
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('stays 0 without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const { result } = renderHook(() => useElementWidth({ current: document.createElement('div') }))
    expect(result.current).toBe(0)
  })
})
