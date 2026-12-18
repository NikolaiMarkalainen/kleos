import { act, renderHook } from '@testing-library/react'
import { navigate, usePathname } from './usePathname'

describe('usePathname', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('follows navigate() and the browser back button', () => {
    const { result } = renderHook(() => usePathname())
    expect(result.current).toBe('/')

    act(() => navigate('/edit'))
    expect(result.current).toBe('/edit')
    expect(window.location.pathname).toBe('/edit')

    act(() => {
      window.history.replaceState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(result.current).toBe('/')
  })

  it('does not add a history entry when already there', () => {
    const before = window.history.length
    act(() => navigate('/'))
    expect(window.history.length).toBe(before)
  })
})
