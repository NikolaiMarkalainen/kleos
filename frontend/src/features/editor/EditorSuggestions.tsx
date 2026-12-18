import type { Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { FindingItem } from '../../components/FindingItem'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { SectionSuggestion } from '../../types/cv'
import { cn } from '../../utils/cn'
import { pageOf, suggestionKey } from '../upload/findings'
import { severityOrder } from '../../components/severity'
import {
  canCheck,
  canCheckEntryFinding,
  findingEntry,
  isEntryFindingResolved,
  isSuggestionResolved,
  standardKinds,
  type DraftAction,
  type ResumeDraft,
  type StandardKind,
} from './draft'
import { entryFieldId, HEADER_FIELD_ID, headingFieldId, jumpTo, textFieldId } from './fields'

type EditorSuggestionsProps = {
  suggestions: readonly SectionSuggestion[]
  draft: ResumeDraft
  dispatch: Dispatch<DraftAction>
  onAdd: (kind: StandardKind) => void
}

/** Brings a field into view and focuses it; selects `text` in it when given. */
/**
 * The report's findings next to the editor, with a shortcut to act on each.
 * Each turns into "Fixed" once the draft deals with it, or once the user marks it done
 * where the app cannot check (such as a location).
 */
export function EditorSuggestions({ suggestions, draft, dispatch, onAdd }: EditorSuggestionsProps) {
  const { t } = useTranslation('editor')
  const { t: tUpload } = useTranslation('upload')
  const entryFindings = draft.entryFindings ?? []
  const total = suggestions.length + entryFindings.length
  if (total === 0) return null
  const fixed =
    suggestions.filter((s) => isSuggestionResolved(draft, s)).length +
    entryFindings.filter((f) => isEntryFindingResolved(draft, f)).length

  function action(suggestion: SectionSuggestion, resolved: boolean) {
    switch (suggestion.type) {
      case 'add_section': {
        const kind = suggestion.kind
        if (resolved || !(standardKinds as readonly string[]).includes(kind)) return null
        return (
          <SecondaryButton onClick={() => onAdd(kind as StandardKind)}>
            {t('suggestions.add', { section: tUpload(`sections.${kind}`) })}
          </SecondaryButton>
        )
      }
      case 'add_contact_field':
        return resolved ? null : (
          <SecondaryButton onClick={() => jumpTo(HEADER_FIELD_ID)}>
            {t('suggestions.goToContact')}
          </SecondaryButton>
        )
      case 'rename_heading': {
        const target = draft.sections.find(
          (s) => s.source?.heading === suggestion.heading && !s.namedByKind,
        )
        return target ? (
          <SecondaryButton onClick={() => jumpTo(headingFieldId(target.id))}>
            {t('suggestions.goTo', { heading: suggestion.heading })}
          </SecondaryButton>
        ) : null
      }
      case 'remove_content': {
        const text = suggestion.text.trim()
        const id = lineFieldId(draft, text)
        if (!id) return null
        return (
          <SecondaryButton onClick={() => jumpTo(id, text)}>{t('suggestions.goToLine')}</SecondaryButton>
        )
      }
    }
  }

  function doneToggle(key: string, markedDone: boolean) {
    return (
      <SecondaryButton onClick={() => dispatch({ type: 'done', key, done: !markedDone })}>
        {markedDone ? t('suggestions.undoDone') : t('suggestions.markDone')}
      </SecondaryButton>
    )
  }

  const items = [
    ...suggestions.map((suggestion) => {
      const key = suggestionKey(suggestion)
      const resolved = isSuggestionResolved(draft, suggestion)
      const markedDone = draft.done.includes(key)
      const page = pageOf(suggestion)
      const shortcut = action(suggestion, resolved)
      const manual = !canCheck(suggestion) || markedDone
      return {
        severity: suggestion.severity,
        node: (
          <FindingItem
            key={key}
            severity={suggestion.severity}
            severityLabel={tUpload(`severity.${suggestion.severity}`)}
            title={suggestion.title}
            location={page === undefined ? undefined : tUpload('report.location', { page })}
            fixed={resolved}
            fixedLabel={t('suggestions.fixed')}
          >
            {suggestion.type === 'remove_content' && !resolved && (
              <span className="block border-l-2 border-ink-700 pl-2 font-mono text-xs break-words text-ink-50">
                {suggestion.text}
              </span>
            )}
            {!resolved && <span className="block">{suggestion.fix}</span>}
            {(shortcut || manual) && (
              <span className="flex flex-wrap gap-2 pt-1">
                {shortcut}
                {manual && doneToggle(key, markedDone)}
              </span>
            )}
          </FindingItem>
        ),
      }
    }),
    ...entryFindings.map((finding) => {
      const resolved = isEntryFindingResolved(draft, finding)
      const markedDone = draft.done.includes(finding.key)
      const manual = !canCheckEntryFinding(finding) || markedDone
      const entry = findingEntry(draft, finding)
      return {
        severity: finding.severity,
        node: (
          <FindingItem
            key={finding.key}
            severity={finding.severity}
            severityLabel={tUpload(`severity.${finding.severity}`)}
            title={finding.title}
            fixed={resolved}
            fixedLabel={t('suggestions.fixed')}
          >
            {finding.subject && (
              <span className="block text-ink-50">
                {t('suggestions.about', { subject: finding.subject })}
              </span>
            )}
            {finding.bullet && !resolved && (
              <span className="block border-l-2 border-ink-700 pl-2 font-mono text-xs break-words text-ink-50">
                {finding.bullet}
              </span>
            )}
            {!resolved && <span className="block">{finding.fix}</span>}
            {((entry && !resolved) || manual) && (
              <span className="flex flex-wrap gap-2 pt-1">
                {entry && !resolved && (
                  <SecondaryButton
                    onClick={() =>
                      finding.bullet
                        ? jumpTo(entryFieldId(entry.id, 'bullets'), finding.bullet)
                        : jumpTo(entryFieldId(entry.id, 'title'))
                    }
                  >
                    {t('suggestions.goToEntry')}
                  </SecondaryButton>
                )}
                {manual && doneToggle(finding.key, markedDone)}
              </span>
            )}
          </FindingItem>
        ),
      }
    }),
  ]

  return (
    <section aria-labelledby="editor-suggestions-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="editor-suggestions-heading" className="text-lg font-semibold">
          {t('suggestions.heading')}
        </h2>
        <p
          className={cn(
            'font-mono text-xs',
            fixed === total ? 'text-signal' : 'text-ink-400',
          )}
        >
          {t('suggestions.progress', { fixed, total })}
        </p>
      </div>
      <ul className="mt-3 divide-y divide-ink-700 border-y border-ink-700">
        {items
          .sort((a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity))
          .map((item) => item.node)}
      </ul>
    </section>
  )
}

/** The field that holds `text`: the header, a section's text, or a field of an entry. */
function lineFieldId(draft: ResumeDraft, text: string) {
  if (draft.header.includes(text)) return HEADER_FIELD_ID
  for (const section of draft.sections) {
    if (section.body.includes(text)) return textFieldId(section.id)
    for (const entry of section.entries ?? []) {
      const fields = ['title', 'organization', 'location', 'start', 'end', 'bullets'] as const
      const field = fields.find((f) => entry[f].includes(text))
      if (field) return entryFieldId(entry.id, field)
    }
  }
  return undefined
}
