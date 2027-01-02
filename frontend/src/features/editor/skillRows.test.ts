import { bodyFromRows, rowsFromBody } from './skillRows'

describe('skill rows', () => {
  it('joins a group that the PDF broke over two lines', () => {
    const rows = rowsFromBody('Frontend: React,\nFlutter\n• Tools: Git\nRust, Go')
    expect(rows.map((r) => [r.grouped, r.name, r.skills])).toEqual([
      [true, 'Frontend', 'React, Flutter'],
      [true, 'Tools', 'Git'],
      [false, '', 'Rust, Go'],
    ])
    expect(bodyFromRows(rows)).toBe('Frontend: React, Flutter\n• Tools: Git\nRust, Go')
  })
})
