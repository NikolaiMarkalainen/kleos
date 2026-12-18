import { useTranslation } from 'react-i18next'
import { useCountUp } from '../../hooks/useCountUp'
import { cn } from '../../utils/cn'

type Severity = 'critical' | 'warning' | 'suggestion'

type ExampleFinding = {
  id: 'columns' | 'dates' | 'filler'
  severity: Severity
  page: number
}

const SCORE_BEFORE = 54
const SCORE_AFTER = 91

const exampleFindings: ExampleFinding[] = [
  { id: 'columns', severity: 'critical', page: 1 },
  { id: 'dates', severity: 'warning', page: 2 },
  { id: 'filler', severity: 'suggestion', page: 1 },
]

/** Severity is shown as color plus a shape and a text label, never by color alone. */
const severityStyle: Record<Severity, { icon: string; text: string; chip: string; edge: string }> = {
  critical: {
    icon: '▲',
    text: 'text-critical',
    chip: 'bg-critical/15 text-critical',
    edge: 'border-critical',
  },
  warning: {
    icon: '◆',
    text: 'text-warning',
    chip: 'bg-warning/15 text-warning',
    edge: 'border-warning',
  },
  suggestion: {
    icon: '○',
    text: 'text-suggestion',
    chip: 'bg-suggestion/15 text-suggestion',
    edge: 'border-suggestion',
  },
}

const colorTransition = 'transition-colors duration-500 motion-reduce:transition-none'

/**
 * A static example of an audit report for the landing screen: the score counts up
 * from "your resume today" to "with Kleos" and the findings flip to fixed.
 * Hovering the report (or tapping it on touch screens) plays it again once it has finished.
 * Clearly captioned as an example: it is not real data.
 */
export function ScanPreview() {
  const { t } = useTranslation('landing')
  const {
    value: score,
    done,
    replay,
  } = useCountUp(SCORE_BEFORE, SCORE_AFTER, {
    delay: 1200,
    replayDelay: 500,
    duration: 1800,
  })
  const improving = score > SCORE_BEFORE || done
  const phase = done ? 'after' : 'before'

  return (
    <figure
      aria-labelledby="scan-preview-caption"
      onPointerEnter={() => {
        if (done) replay()
      }}
      className="relative overflow-hidden rounded-xl border border-ink-700 bg-ink-900 p-5 transition-colors duration-300 hover:border-ink-400 motion-reduce:transition-none sm:p-6"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px animate-scan bg-signal/60 motion-reduce:hidden"
      />

      <figcaption
        id="scan-preview-caption"
        className="flex items-center gap-2 font-mono text-xs tracking-widest text-ink-400 uppercase"
      >
        <span aria-hidden="true" className="size-2 rounded-full bg-signal" />
        {t('preview.caption')}
      </figcaption>

      <p className="sr-only">
        {t('preview.summary', { before: SCORE_BEFORE, after: SCORE_AFTER })}
      </p>

      <div aria-hidden="true" className="mt-5 flex items-end justify-between gap-4 font-mono">
        <div>
          <p className="text-sm text-ink-200">{t('preview.scoreLabel')}</p>
          <p
            className={cn(
              'mt-1 text-xs tracking-wider uppercase transition-colors duration-500 motion-reduce:transition-none',
              done ? 'text-signal' : 'text-ink-400',
            )}
          >
            {t(`preview.phase.${phase}`)}
          </p>
        </div>
        <div className="flex items-baseline gap-2">
          <span
            className={cn(
              'rounded-sm bg-signal/15 px-1.5 py-0.5 text-xs text-signal transition-opacity duration-500 motion-reduce:transition-none',
              done ? 'opacity-100' : 'opacity-0',
            )}
          >
            {t('preview.delta', { delta: SCORE_AFTER - SCORE_BEFORE })}
          </span>
          <span
            className={cn(
              'text-2xl font-medium tabular-nums transition-colors duration-500 motion-reduce:transition-none',
              improving ? 'text-signal' : 'text-ink-50',
            )}
          >
            {t('preview.score', { score })}
          </span>
        </div>
      </div>
      <div aria-hidden="true" className="mt-3 h-1 bg-ink-700">
        <div
          className={cn(
            'h-1 origin-left transition-all ease-out motion-reduce:transition-none',
            // Grow slowly with the count; snap back quickly when the report replays.
            improving ? 'scale-x-91 bg-signal duration-1800' : 'scale-x-54 bg-ink-400 duration-300',
          )}
        />
      </div>
      <p aria-hidden="true" className="mt-3 min-h-10 text-sm text-ink-200">
        {t(`preview.scoreHint.${phase}`)}
      </p>

      <p className="mt-6 font-mono text-xs tracking-widest text-ink-400 uppercase">
        {t('preview.findingsLabel')}
      </p>
      <ul className="mt-3 divide-y divide-ink-700 border-y border-ink-700">
        {exampleFindings.map(({ id, severity, page }) => (
          <li
            key={id}
            className={cn(
              'flex gap-3 border-l-2 py-3 pl-3 text-sm',
              colorTransition,
              done ? 'border-signal/40' : severityStyle[severity].edge,
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'w-4 shrink-0 text-center',
                colorTransition,
                done ? 'text-signal' : severityStyle[severity].text,
              )}
            >
              {done ? '✓' : severityStyle[severity].icon}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  'inline-block rounded-sm px-1.5 py-0.5 font-mono text-xs tracking-wider uppercase',
                  // Keeps its severity color after the fix, so you still see what was fixed.
                  severityStyle[severity].chip,
                )}
              >
                {t(`preview.severity.${severity}`)}
              </span>
              <span
                className={cn('mt-1 block', colorTransition, done ? 'text-ink-400' : 'text-ink-50')}
              >
                {t(`preview.findings.${id}`)}
              </span>
            </span>
            <span className="shrink-0 font-mono text-xs">
              {done ? (
                <span className="text-signal">{t('preview.fixed')}</span>
              ) : (
                <span className="text-ink-400">{t('preview.location', { page })}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
