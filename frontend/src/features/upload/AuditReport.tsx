import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { FindingItem } from '../../components/FindingItem'
import { severityOrder, severityStyle } from '../../components/severity'
import type { CvSections } from '../../types/cv'
import { cn } from '../../utils/cn'
import { countBySeverity, toFindings, type Finding } from './findings'

type AuditReportProps = {
  fileName: string
  result: CvSections
}

/** Whether the server found anything at all to read in the resume. */
function hasText(result: CvSections) {
  return result.header.length > 0 || result.sections.length > 0
}

/**
 * The audit report for an uploaded resume, in the same style as the landing page's
 * example report: a summary by severity, the findings most serious first, and the
 * sections that were recognized.
 */
export function AuditReport({ fileName, result }: AuditReportProps) {
  const { t } = useTranslation('upload')
  const captionId = useId()
  const findings = toFindings(result.suggestions)
  const counts = countBySeverity(findings)

  return (
    <section
      aria-labelledby={captionId}
      className="rounded-xl border border-ink-700 bg-ink-900 p-5 sm:p-6"
    >
      <h2
        id={captionId}
        className="flex flex-wrap items-center gap-x-2 font-mono text-xs tracking-widest text-ink-400 uppercase"
      >
        <span aria-hidden="true" className="size-2 rounded-full bg-signal" />
        {t('report.caption')}{' '}
        <span className="min-w-0 break-all normal-case tracking-normal text-ink-200">
          {fileName}
        </span>
      </h2>

      {hasText(result) ? (
        <>
          <Summary findings={findings} counts={counts} />
          {findings.length > 0 && <FindingList findings={findings} />}
          <SectionList result={result} />
        </>
      ) : (
        <p className="mt-5 flex gap-3 text-ink-50">
          <span aria-hidden="true" className="text-warning">
            {severityStyle.warning.icon}
          </span>
          {t('noText')}
        </p>
      )}

      <p className="mt-6 text-xs text-ink-400">{t('report.scope')}</p>
    </section>
  )
}

function Summary({
  findings,
  counts,
}: {
  findings: Finding[]
  counts: ReturnType<typeof countBySeverity>
}) {
  const { t } = useTranslation('upload')

  if (findings.length === 0) {
    return (
      <div className="mt-5">
        <p className="flex gap-3 text-ink-50">
          <span aria-hidden="true" className="text-signal">
            ✓
          </span>
          {t('report.summary', { count: 0 })}
        </p>
        <p className="mt-2 text-sm text-ink-200">{t('report.allClear')}</p>
      </div>
    )
  }

  return (
    <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-ink-50">
      <span>{t('report.summary', { count: findings.length })}</span>
      {severityOrder
        .filter((severity) => counts[severity] > 0)
        .map((severity) => (
          <span
            key={severity}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 font-mono text-xs',
              severityStyle[severity].chip,
            )}
          >
            <span aria-hidden="true">{severityStyle[severity].icon}</span>
            {t(`report.severityCount.${severity}`, { count: counts[severity] })}
          </span>
        ))}
    </p>
  )
}

function FindingList({ findings }: { findings: Finding[] }) {
  const { t } = useTranslation('upload')

  return (
    <>
      <h3 className="mt-6 font-mono text-xs tracking-widest text-ink-400 uppercase">
        {t('report.findingsLabel')}
      </h3>
      <ul className="mt-3 divide-y divide-ink-700 border-y border-ink-700">
        {findings.map(({ severity, suggestion }, index) => {
          const severityLabel = t(`severity.${severity}`)
          if (suggestion.type === 'add_section') {
            const section = t(`sections.${suggestion.kind}`)
            return (
              <FindingItem
                key={index}
                severity={severity}
                severityLabel={severityLabel}
                title={t('findings.add_section.title', { section })}
              >
                {t('findings.add_section.body', { section })}
              </FindingItem>
            )
          }
          return (
            <FindingItem
              key={index}
              severity={severity}
              severityLabel={severityLabel}
              title={t('findings.rename_heading.title', { heading: suggestion.heading })}
              location={t('report.location', { page: suggestion.page })}
            >
              {t('findings.rename_heading.body')}
            </FindingItem>
          )
        })}
      </ul>
    </>
  )
}

function SectionList({ result }: { result: CvSections }) {
  const { t } = useTranslation('upload')

  return (
    <>
      <h3 className="mt-6 font-mono text-xs tracking-widest text-ink-400 uppercase">
        {t('report.sectionsLabel')}
      </h3>
      {result.sections.length === 0 ? (
        <p className="mt-3 text-sm text-ink-200">{t('report.noSections')}</p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {result.sections.map((section, index) => (
            <li
              key={index}
              className="inline-flex max-w-full items-center gap-2 rounded-sm border border-ink-700 px-2 py-1 text-sm"
            >
              <span
                aria-hidden="true"
                className={section.standardHeading ? 'text-signal' : 'text-warning'}
              >
                {section.standardHeading ? '✓' : severityStyle.warning.icon}
              </span>
              <span className="min-w-0 break-words text-ink-50">{section.heading.text}</span>
              <span className="font-mono text-xs text-ink-400">
                {section.standardHeading ? t('report.standardHeading') : t('report.unusualHeading')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
