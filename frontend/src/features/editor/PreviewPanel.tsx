import { useEffect, useId, useMemo, useRef, useState, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { PrimaryButton } from '../../components/PrimaryButton'
import type { SectionSuggestion } from '../../types/cv'
import { cn } from '../../utils/cn'
import { missingParts } from './additions'
import type { ResumeDraft, StandardKind } from './draft'
import { PREVIEW_HEADING_ID } from './fields'
import type { Part } from './places'
import { ResumePreview } from './ResumePreview'
import { applyOpenProposals, type EditorAction } from './review'

type PreviewPanelProps = {
  /** The report's findings: what is missing is outlined where it would go. */
  suggestions: readonly SectionSuggestion[]
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
  /** The part whose fields are open. */
  selected: Part | null
  onSelect: (part: Part) => void
  onAdd: (kind: StandardKind) => void
  className?: string
}

const views = ['suggested', 'current'] as const

/**
 * The live preview. While there are suggested rewrites to decide on, it shows the resume
 * with all of them applied and marked, and outlines what is still missing, next to a switch back to the current version.
 * Nothing changes until the user accepts, and only accepted text is printed.
 */
export function PreviewPanel({
  suggestions,
  draft,
  dispatch,
  selected,
  onSelect,
  onAdd,
  className,
}: PreviewPanelProps) {
  const { t } = useTranslation('editor')
  const name = useId()
  const [view, setView] = useState<(typeof views)[number]>('suggested')
  const suggested = useMemo(() => applyOpenProposals(draft), [draft])
  const count = suggested.applied.length
  const missing = useMemo(
    () => missingParts(suggested.draft, suggestions),
    [suggested, suggestions],
  )
  const hasMissing = missing.sections.length + missing.contact.length > 0
  const hasSuggestions = count > 0 || hasMissing
  const showSuggested = count > 0 && view === 'suggested'
  const shownMissing = view === 'suggested' ? missing : undefined
  const marked = useMemo(() => new Set(suggested.applied), [suggested])

  // Opened from the list or a finding: bring the part into view here too.
  const panel = useRef<HTMLElement>(null)
  const selectedKey = selected && JSON.stringify(selected)
  useEffect(() => {
    if (!selectedKey) return
    panel.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' })
  }, [selectedKey])

  const clickable = { selected, onSelect, onAdd }

  return (
    // On wide screens the preview is a column that scrolls on its own.
    <section
      ref={panel}
      tabIndex={0}
      aria-labelledby={PREVIEW_HEADING_ID}
      className={cn(
        'min-w-0 bg-ink-900 px-4 py-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal sm:px-6 lg:overflow-y-auto lg:overscroll-contain print:overflow-visible print:bg-white print:p-0',
        className,
      )}
    >
      <h2
        id={PREVIEW_HEADING_ID}
        tabIndex={-1}
        className="sr-only focus:outline-none print:hidden"
      >
        {t('preview.heading')}
      </h2>

      {hasSuggestions && (
        <div className="mx-auto mb-4 max-w-[210mm] print:hidden">
          <fieldset>
            <legend className="sr-only">{t('preview.viewLegend')}</legend>
            <div className="flex flex-wrap gap-2">
              {views.map((option) => (
                <label
                  key={option}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-signal motion-reduce:transition-none',
                    option === view
                      ? 'border-signal bg-signal/10 text-ink-50'
                      : 'border-ink-700 text-ink-200 hover:border-ink-400',
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    checked={option === view}
                    onChange={() => setView(option)}
                    className="size-4 accent-signal"
                  />
                  {t(`preview.views.${option}`)}
                </label>
              ))}
            </div>
          </fieldset>
          {hasMissing && view === 'suggested' && (
            <p className="mt-3 text-sm text-ink-200">{t('preview.missingHint')}</p>
          )}
          {showSuggested && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="min-w-48 flex-1 text-sm text-ink-200">
                {t('preview.suggestedHint', { count })}
              </p>
              <PrimaryButton size="sm" onClick={() => dispatch({ type: 'acceptAll' })}>
                {t('preview.acceptAll', { count })}
              </PrimaryButton>
            </div>
          )}
        </div>
      )}

      {showSuggested ? (
        <>
          <div className="print:hidden">
            <ResumePreview
              draft={suggested.draft}
              marked={marked}
              missing={shownMissing}
              {...clickable}
            />
          </div>
          <div className="hidden print:block">
            <ResumePreview draft={draft} />
          </div>
        </>
      ) : (
        <ResumePreview draft={draft} missing={shownMissing} {...clickable} />
      )}
    </section>
  )
}
