import { textareaRows } from './textareaRows'

describe('textareaRows', () => {
  it('fits the text plus one spare row', () => {
    expect(textareaRows('a\nb\nc\nd')).toBe(5)
  })

  it('stays within the limits', () => {
    expect(textareaRows('')).toBe(3)
    expect(textareaRows('x\n'.repeat(40))).toBe(16)
    expect(textareaRows('a', 1, 4)).toBe(2)
  })
})
