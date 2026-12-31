/** Opens the print dialog with `title` as the suggested file name; `onDone` runs afterwards. */
export function printAs(title: string, onDone?: () => void) {
  const before = document.title
  const restore = () => {
    document.title = before
    onDone?.()
  }
  window.addEventListener('afterprint', restore, { once: true })
  document.title = title
  window.print()
}

/** "Jane Example", "CV", "fi" as a file name: "Jane_Example_CV_FI". */
export function documentTitle(name: string, kind: string, language: string) {
  return [name, kind, language.toUpperCase()]
    .map((part) => part.trim().replace(/[^\p{L}\p{N}-]+/gu, '_'))
    .filter(Boolean)
    .join('_')
}
