import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { HEADER_FIELD_ID } from './fields'
import { applyHeaderFix, checkHeader } from './headerCheck'
import type { ResumeLanguage } from './language'
import { useGoTo } from './places'

type HeaderChecksProps = {
  header: string
  headline?: string
  language: ResumeLanguage
  onChange: (header: string) => void
}

/** What is right and what looks off in the name and contact details, with a fix where it is clear. */
export function HeaderChecks({ header, headline, language, onChange }: HeaderChecksProps) {
  const { t } = useTranslation('editor')
  const goTo = useGoTo()
  const { fine, issues } = useMemo(
    () => checkHeader(header, language, headline),
    [header, language, headline],
  )
  if (fine.length + issues.length === 0) return null

  return (
    <section
      aria-label={t('headerCheck.label')}
      className="mt-3 rounded-md border border-ink-700 bg-ink-900 p-3 text-sm"
    >
      {issues.length > 0 && (
        <ul className="space-y-3">
          {issues.map((issue) => (
            <li key={`${issue.problem}:${issue.text}`} className="flex gap-2">
              <span aria-hidden="true" className={severityStyle.warning.text}>
                {severityStyle.warning.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-ink-50">
                  {t(`headerCheck.problems.${issue.problem}`, { text: issue.text })}
                </p>
                {issue.fix !== undefined ? (
                  <SecondaryButton
                    className="mt-2"
                    onClick={() => onChange(applyHeaderFix(header, issue))}
                  >
                    <span className="min-w-0 break-all">
                      {issue.problem === 'several_on_line'
                        ? t('headerCheck.split')
                        : issue.fix
                          ? t('headerCheck.change', { fix: issue.fix })
                          : t('headerCheck.removeLine')}
                    </span>
                  </SecondaryButton>
                ) : (
                  <SecondaryButton
                    className="mt-2"
                    aria-label={t('headerCheck.editLabel', { text: issue.text })}
                    onClick={() => goTo(HEADER_FIELD_ID, issue.text)}
                  >
                    {t('headerCheck.edit')}
                  </SecondaryButton>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {fine.length > 0 && (
        <ul className={issues.length > 0 ? 'mt-3 space-y-1 border-t border-ink-700 pt-3' : 'space-y-1'}>
          {fine.map(({ kind, text }) => (
            <li key={`${kind}:${text}`} className="flex gap-2 text-ink-200">
              <span aria-hidden="true" className="text-signal">
                ✓
              </span>
              <span className="min-w-0 break-words">
                {t(`headerCheck.kinds.${kind}`)}: {text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
