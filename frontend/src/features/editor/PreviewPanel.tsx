import { useId, useMemo, useState, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { PrimaryButton } from '../../components/PrimaryButton'
import { cn } from '../../utils/cn'
import type { ResumeDraft } from './draft'
import { ResumePreview } from './ResumePreview'
import { applyOpenProposals, type EditorAction } from './review'

type PreviewPanelProps = {
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
}

const views = ['suggested', 'current'] as const

/**
 * The live preview. While there are suggested rewrites to decide on, it shows the resume
 * with all of them applied and marked, next to a switch back to the current version.
 * Nothing changes until the user accepts, and only accepted text is printed.
 */
export function PreviewPanel({ draft, dispatch }: PreviewPanelProps) {
  const { t } = useTranslation('editor')
  const name = useId()
  const [view, setView] = useState<(typeof views)[number]>('suggested')
  const suggested = useMemo(() => applyOpenProposals(draft), [draft])
  const count = suggested.applied.length
  const showSuggested = count > 0 && view === 'suggested'
  const marked = useMemo(() => new Set(suggested.applied), [suggested])

  return (
    <section
      aria-labelledby="editor-preview-heading"
      className="min-w-0 lg:sticky lg:top-24 print:static"
    >
      <h2 id="editor-preview-heading" className="text-lg font-semibold print:hidden">
        {t('preview.heading')}
      </h2>

      {count > 0 && (
        <div className="mt-2 print:hidden">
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

      {/* On wide screens the preview stays in view and scrolls on its own when the resume is long. */}
      <div
        tabIndex={0}
        aria-labelledby="editor-preview-heading"
        className={cn(
          'mt-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal lg:overflow-y-auto lg:overscroll-contain print:mt-0 print:max-h-none print:overflow-visible',
          count > 0 ? 'lg:max-h-[calc(100dvh-17rem)]' : 'lg:max-h-[calc(100dvh-10rem)]',
        )}
      >
        {showSuggested ? (
          <>
            <div className="print:hidden">
              <ResumePreview draft={suggested.draft} marked={marked} />
            </div>
            <div className="hidden print:block">
              <ResumePreview draft={draft} />
            </div>
          </>
        ) : (
          <ResumePreview draft={draft} />
        )}
      </div>
    </section>
  )
}
