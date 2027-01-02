import { useMemo, type Dispatch, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import type { SectionSuggestion } from '../../types/cv'
import { missingParts, missingSkills } from './additions'
import type { ResumeDraft, StandardKind } from './draft'
import { HEADER_FIELD_ID, PREVIEW_HEADING_ID, REVIEW_HEADING_ID } from './fields'
import { headingName } from './language'
import { useGoTo } from './places'
import { applyOpenProposals, type EditorAction } from './review'

type AdditionsPanelProps = {
  suggestions: readonly SectionSuggestion[]
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
  /** Adds the section and opens it. */
  onAdd: (kind: StandardKind) => void
}

/**
 * At the top of the editor: everything Kleos suggests adding, in one place, each with a
 * button that adds it or goes to where it belongs. The preview shows the same gaps in place.
 */
export function AdditionsPanel({ suggestions, draft, dispatch, onAdd }: AdditionsPanelProps) {
  const { t } = useTranslation('editor')
  const goTo = useGoTo()
  const { t: tUpload } = useTranslation('upload')
  const rewrites = useMemo(() => applyOpenProposals(draft), [draft])
  const count = rewrites.applied.length
  // A suggested new summary is a rewrite to review, not a gap to fill by hand.
  const { sections, contact } = missingParts(rewrites.draft, suggestions)
  const skills = missingSkills(draft)
  const nothing = count + sections.length + contact.length + skills.length === 0

  return (
    <section
      aria-labelledby="editor-additions-heading"
      className="rounded-md border border-signal/40 bg-ink-900 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="editor-additions-heading" className="text-lg font-semibold">
          {t('additions.heading')}
        </h2>
        {!nothing && (
          <SecondaryButton className="lg:hidden" onClick={() => goTo(PREVIEW_HEADING_ID)}>
            {t('additions.seePreview')}
          </SecondaryButton>
        )}
      </div>
      <p className="mt-1 text-sm text-ink-200">
        {nothing ? t('additions.nothing') : t('additions.intro')}
      </p>

      {count > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <p className="font-medium text-ink-50">{t('additions.rewrites', { count })}</p>
          <SecondaryButton onClick={() => goTo(REVIEW_HEADING_ID)}>
            {t('additions.review')}
          </SecondaryButton>
        </div>
      )}
      {sections.length > 0 && (
        <Group label={t('additions.sections')}>
          {sections.map((kind) => (
            <AddButton
              key={kind}
              label={tUpload(`sections.${kind}`)}
              onClick={() => onAdd(kind)}
            />
          ))}
        </Group>
      )}
      {contact.length > 0 && (
        <Group label={t('additions.contact')}>
          {contact.map((field) => (
            <AddButton
              key={field}
              label={tUpload(`contactFields.${field}`)}
              onClick={() => goTo(HEADER_FIELD_ID)}
            />
          ))}
        </Group>
      )}
      {skills.length > 0 && (
        <Group label={t('additions.skills')}>
          {skills.map(({ term }) => (
            <AddButton
              key={term}
              label={term}
              onClick={() =>
                dispatch({
                  type: 'addSkill',
                  skill: term,
                  heading: headingName('skills', draft.language),
                })
              }
            />
          ))}
        </Group>
      )}
    </section>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="mt-4">
      <p className="text-sm font-medium text-ink-50">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <SecondaryButton onClick={onClick}>
      <span aria-hidden="true" className="text-signal">
        +
      </span>
      {label}
    </SecondaryButton>
  )
}
