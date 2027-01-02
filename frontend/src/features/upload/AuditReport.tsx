import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { FindingItem } from '../../components/FindingItem'
import { PrimaryButton } from '../../components/PrimaryButton'
import { severityOrder, severityStyle } from '../../components/severity'
import type { CvSections, SectionSuggestion } from '../../types/cv'
import { cn } from '../../utils/cn'
import { DeleteReport } from './DeleteReport'
import { EDIT_BUTTON_ID } from './editButton'
import { countBySeverity, pageOf, suggestionKey } from './findings'
import { TailorForm } from './TailorForm'

type AuditReportProps = {
  fileName: string
  result: CvSections
  /** Opens the editor for this resume; no button when left out. */
  onEdit?: () => void
  /** Opens the editor and tailors the resume to this job ad; no form when left out. */
  onTailor?: (jobAd: string) => void
  /** Deletes the report and its edits; no button when left out. */
  onDelete?: () => void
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
export function AuditReport({ fileName, result, onEdit, onTailor, onDelete }: AuditReportProps) {
  const { t } = useTranslation('upload')
  const captionId = useId()
  const findings = result.suggestions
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
          {onTailor && <TailorForm onTailor={onTailor} />}
          {findings.length > 0 && <FindingList findings={findings} />}
          <SectionList result={result} />
          <CouldAdd result={result} />
        </>
      ) : (
        <p className="mt-5 flex gap-3 text-ink-50">
          <span aria-hidden="true" className="text-warning">
            {severityStyle.warning.icon}
          </span>
          {t('noText')}
        </p>
      )}

      {(onEdit || onDelete) && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {onEdit && hasText(result) && (
            <PrimaryButton id={EDIT_BUTTON_ID} withArrow onClick={onEdit}>
              {t('report.edit')}
            </PrimaryButton>
          )}
          {onDelete && <DeleteReport onDelete={onDelete} />}
        </div>
      )}

      <p className="mt-6 text-xs text-ink-400">{t('report.scope')}</p>
    </section>
  )
}

function Summary({
  findings,
  counts,
}: {
  findings: SectionSuggestion[]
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

function FindingList({ findings }: { findings: SectionSuggestion[] }) {
  const { t } = useTranslation('upload')

  return (
    <>
      <h3 className="mt-6 font-mono text-xs tracking-widest text-ink-400 uppercase">
        {t('report.findingsLabel')}
      </h3>
      <ul className="mt-3 divide-y divide-ink-700 border-y border-ink-700">
        {findings.map((finding) => {
          const page = pageOf(finding)
          return (
            <FindingItem
              key={suggestionKey(finding)}
              severity={finding.severity}
              severityLabel={t(`severity.${finding.severity}`)}
              title={finding.title}
              location={page === undefined ? undefined : t('report.location', { page })}
            >
              {finding.type === 'remove_content' && (
                <span className="block border-l-2 border-ink-700 pl-2 font-mono text-xs break-words text-ink-50">
                  {finding.text}
                </span>
              )}
              <span className="block">{finding.why}</span>
              <span className="block">
                <span className="font-medium text-ink-50">{t('report.fixLabel')}</span> {finding.fix}
              </span>
            </FindingItem>
          )
        })}
      </ul>
    </>
  )
}

/** Optional sections and contact details the resume does not have: never findings, just ideas. */
function CouldAdd({ result }: { result: CvSections }) {
  const { t } = useTranslation('upload')
  const ideas = [
    ...result.checklist.sections
      .filter((item) => item.importance === 'optional' && !item.present && item.kind !== 'contact')
      .map((item) => t(`sections.${item.kind}`)),
    ...result.checklist.contactFields
      .filter((item) => item.importance === 'optional' && !item.present)
      .map((item) => t(`contactFields.${item.field}`)),
  ]
  if (ideas.length === 0) return null
  return (
    <p className="mt-4 text-sm text-ink-200">
      <span className="font-medium text-ink-50">{t('report.couldAdd')}</span> {ideas.join(', ')}
    </p>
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
