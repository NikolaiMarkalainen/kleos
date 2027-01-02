import { useId, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_JOB_AD_CHARS } from '../../types/improve'
import { cn } from '../../utils/cn'
import { fieldClasses } from './fields'

type JobAdFieldProps = {
  label: string
  hint: string
  value: string
  onChange: (text: string) => void
  ref?: Ref<HTMLTextAreaElement>
  id?: string
}

/** Where a job ad is pasted, with how much of the allowed length it uses. */
export function JobAdField({ label, hint, value, onChange, ref, id }: JobAdFieldProps) {
  const { t } = useTranslation('editor')
  const ownId = useId()
  const fieldId = id ?? ownId
  const hintId = useId()
  const countId = useId()
  const tooLong = value.length > MAX_JOB_AD_CHARS

  return (
    <div className="mt-4">
      <label
        htmlFor={fieldId}
        className="block font-mono text-xs tracking-widest text-ink-400 uppercase"
      >
        {label}
      </label>
      <textarea
        ref={ref}
        id={fieldId}
        value={value}
        rows={5}
        aria-describedby={`${hintId} ${countId}`}
        aria-invalid={tooLong || undefined}
        onChange={(event) => onChange(event.target.value)}
        className={cn(fieldClasses, 'mt-2 max-h-[40vh] min-h-28 resize-y leading-relaxed')}
      />
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-ink-400">
        <p id={hintId}>{hint}</p>
        <p id={countId} className={cn('font-mono', tooLong && 'text-ink-50')}>
          {t('tailor.jobAdCount', {
            count: value.length.toLocaleString('en'),
            max: MAX_JOB_AD_CHARS.toLocaleString('en'),
          })}
        </p>
      </div>
    </div>
  )
}
