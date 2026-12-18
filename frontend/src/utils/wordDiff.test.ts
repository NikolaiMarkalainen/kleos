import { diffSide, wordDiff } from './wordDiff'

const join = (parts: { text: string }[]) => parts.map((p) => p.text).join('')

describe('wordDiff', () => {
  it('marks removed and added words', () => {
    const parts = wordDiff('worked on billing in Rust', 'Built the billing service in Rust.')
    expect(parts).toEqual([
      { text: 'worked on ', change: 'removed' },
      { text: 'Built the ', change: 'added' },
      { text: 'billing ', change: 'same' },
      { text: 'service ', change: 'added' },
      { text: 'in ', change: 'same' },
      { text: 'Rust', change: 'removed' },
      { text: 'Rust.', change: 'added' },
    ])
  })

  it('gives each side back whole', () => {
    const after = 'Built the billing service in Rust.'
    const parts = wordDiff('worked on billing in Rust', after)
    expect(join(diffSide(parts, 'after'))).toBe(after)
    expect(join(diffSide(parts, 'before')).replace(/\s+/g, ' ').trim()).toBe(
      'worked on billing in Rust',
    )
  })

  it('handles empty texts', () => {
    expect(wordDiff('', 'New summary')).toEqual([{ text: 'New summary', change: 'added' }])
    expect(wordDiff('Same', 'Same')).toEqual([{ text: 'Same', change: 'same' }])
  })
})
