import { readSessionJson, removeSessionJson, writeSessionJson } from './sessionJson'

describe('sessionJson', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.sessionStorage.clear()
  })

  it('round-trips a value of the same version', () => {
    writeSessionJson('k', 1, { a: [1, 2] })
    expect(readSessionJson('k', 1)).toEqual({ a: [1, 2] })
    removeSessionJson('k')
    expect(readSessionJson('k', 1)).toBeNull()
  })

  it('ignores another version and unreadable data', () => {
    writeSessionJson('k', 1, 'old')
    expect(readSessionJson('k', 2)).toBeNull()
    window.sessionStorage.setItem('k', '{not json')
    expect(readSessionJson('k', 1)).toBeNull()
  })

  it('fails quietly when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('off')
    })
    expect(() => writeSessionJson('k', 1, 'x')).not.toThrow()
    expect(readSessionJson('k', 1)).toBeNull()
  })
})
