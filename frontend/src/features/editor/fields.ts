/** Shared look of the editor's text fields and pickers. */
export const fieldClasses =
  'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-50 placeholder:text-ink-400 focus-visible:border-signal focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-signal'

/** The DOM id of a section's heading picker, so suggestions can jump to it. */
export function headingFieldId(sectionId: string) {
  return `${sectionId}-heading`
}

/** DOM id of the editor's h1, which takes focus whenever the editor opens. */
export const EDITOR_HEADING_ID = 'editor-heading'

/** DOM id of the name-and-contact text field, so findings can jump to it. */
export const HEADER_FIELD_ID = 'resume-header-text'

/** DOM id of a section's text field. */
export function textFieldId(sectionId: string) {
  return `${sectionId}-text`
}

/** DOM id of one field of an entry (its title, so findings can jump to the entry). */
export function entryFieldId(entryId: string, field: string) {
  return `${entryId}-${field}`
}

/** Scrolls to a field and focuses it, selecting `text` in it when given. */
export function jumpTo(id: string, text?: string) {
  const field = document.getElementById(id)
  if (!field) return
  field.scrollIntoView({ block: 'center' })
  field.focus()
  if (text && field instanceof HTMLTextAreaElement) {
    const start = field.value.indexOf(text)
    if (start !== -1) field.setSelectionRange(start, start + text.length)
  }
}

