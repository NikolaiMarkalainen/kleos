import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PrimaryButton } from '../../components/PrimaryButton'
import { severityStyle } from '../../components/severity'
import { MAX_JOB_AD_CHARS } from '../../types/improve'
import { JobAdField } from '../editor/JobAdField'

type TailorFormProps = {
  /** Opens the editor and starts tailoring to this job ad. */
  onTailor: (jobAd: string) => void
}

/** The short way to a tailored resume, right on the report: paste a job ad and go. */
export function TailorForm({ onTailor }: TailorFormProps) {
  const { t } = useTranslation('upload')
  const { t: tEditor } = useTranslation('editor')
  const [jobAd, setJobAd] = useState('')
  const [triedEmpty, setTriedEmpty] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const tooLong = jobAd.length > MAX_JOB_AD_CHARS
  const error = tooLong
    ? tEditor('tailor.errors.job_too_long')
    : triedEmpty && !jobAd.trim()
      ? t('tailor.empty')
      : null

  function start() {
    if (jobAd.trim() && !tooLong) {
      onTailor(jobAd)
      return
    }
    setTriedEmpty(true)
    field.current?.focus()
  }

  return (
    // The report is a live region: without this, every keystroke's count would be read out.
    <div aria-live="off" className="mt-6 rounded-md border border-signal/40 p-4">
      <h3 className="text-lg font-semibold">{t('tailor.heading')}</h3>
      <p className="mt-1 text-sm text-ink-200">{t('tailor.intro')}</p>
      <JobAdField
        ref={field}
        label={t('tailor.jobAdLabel')}
        hint={t('tailor.jobAdHint')}
        value={jobAd}
        onChange={setJobAd}
      />
      {error && (
        <p role="alert" className="mt-3 flex gap-2 text-sm text-ink-50">
          <span aria-hidden="true" className={severityStyle.critical.text}>
            {severityStyle.critical.icon}
          </span>
          {error}
        </p>
      )}
      <PrimaryButton size="sm" withArrow onClick={start} className="mt-3">
        {t('tailor.button')}
      </PrimaryButton>
    </div>
  )
}
