import { easeOutCubic, interpolate } from './easing'

describe('easeOutCubic', () => {
  it('starts at 0 and ends at 1', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
  })

  it('is past halfway at the midpoint', () => {
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875)
  })

  it('clamps progress outside 0 to 1', () => {
    expect(easeOutCubic(-1)).toBe(0)
    expect(easeOutCubic(2)).toBe(1)
  })
})

describe('interpolate', () => {
  it('returns the endpoints at 0 and 1', () => {
    expect(interpolate(54, 91, 0)).toBe(54)
    expect(interpolate(54, 91, 1)).toBe(91)
  })

  it('works when counting down', () => {
    expect(interpolate(10, 0, 0.5)).toBe(5)
  })
})
