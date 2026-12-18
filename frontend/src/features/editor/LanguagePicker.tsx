import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../utils/cn'
import { resumeLanguages, type ResumeLanguage } from './language'

type LanguagePickerProps = {
  language: ResumeLanguage
  onChange: (language: ResumeLanguage) => void
}

/** Chooses the language the resume is written in, as a row of radio buttons. */
export function LanguagePicker({ language, onChange }: LanguagePickerProps) {
  const { t } = useTranslation('editor')
  const name = useId()
  const hintId = useId()

  return (
    <fieldset aria-describedby={hintId}>
      <legend className="text-lg font-semibold">{t('language.legend')}</legend>
      <p id={hintId} className="mt-1 text-sm text-ink-200">
        {t('language.hint')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {resumeLanguages.map((option) => (
          <label
            key={option}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-signal motion-reduce:transition-none',
              option === language
                ? 'border-signal bg-signal/10 text-ink-50'
                : 'border-ink-700 text-ink-200 hover:border-ink-400',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === language}
              onChange={() => onChange(option)}
              className="size-4 accent-signal"
            />
            {t(`language.options.${option}`)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
