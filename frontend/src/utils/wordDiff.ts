export type DiffPart = { text: string; change: 'same' | 'removed' | 'added' }

/** Words with the spaces after them, so joining the parts gives the text back. */
function tokens(text: string) {
  return text.match(/\S+\s*|\s+/g) ?? []
}

const bare = (token: string) => token.trimEnd()

/**
 * Word-level difference between two texts (longest common subsequence of words).
 * Joining the `same` and `removed` parts gives `before`; `same` and `added` give `after`.
 * Neighboring parts of the same kind are merged.
 */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = tokens(before)
  const b = tokens(after)
  // lengths[i][j] = longest common run of a[i..] and b[j..].
  const lengths = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] =
        bare(a[i]) === bare(b[j])
          ? lengths[i + 1][j + 1] + 1
          : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  }

  const parts: DiffPart[] = []
  const push = (text: string, change: DiffPart['change']) => {
    const last = parts.at(-1)
    if (last?.change === change) last.text += text
    else parts.push({ text, change })
  }
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (bare(a[i]) === bare(b[j])) {
      // Same word; keep the new spacing so `after` joins back exactly.
      push(b[j], 'same')
      i++
      j++
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      push(a[i++], 'removed')
    } else {
      push(b[j++], 'added')
    }
  }
  while (i < a.length) push(a[i++], 'removed')
  while (j < b.length) push(b[j++], 'added')
  return parts
}

/** The parts that make up the `before` or the `after` text. */
export function diffSide(parts: DiffPart[], side: 'before' | 'after') {
  const skip = side === 'before' ? 'added' : 'removed'
  return parts.filter((part) => part.change !== skip)
}
