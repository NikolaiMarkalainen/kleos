/** Rows for a textarea showing `text`: its line count plus one spare, kept within `min`–`max`. */
export function textareaRows(text: string, min = 3, max = 16) {
  return Math.min(max, Math.max(min, text.split('\n').length + 1))
}
