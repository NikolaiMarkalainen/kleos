import { useId, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { PhotoReadError, readPhoto, type PhotoError } from '../../utils/image'

type PhotoFieldProps = {
  photo?: string
  onChange: (dataUrl: string | null) => void
}

/**
 * Optional resume photo, off by default, with advice on where photos are expected.
 * The image is shrunk and kept in the browser; it is never uploaded.
 */
export function PhotoField({ photo, onChange }: PhotoFieldProps) {
  const { t } = useTranslation('editor')
  const [wanted, setWanted] = useState(Boolean(photo))
  const [error, setError] = useState<PhotoError | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const toggleId = useId()
  const adviceId = useId()
  const hintId = useId()

  function toggle(event: ChangeEvent<HTMLInputElement>) {
    setWanted(event.target.checked)
    setError(null)
    if (!event.target.checked) onChange(null)
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      onChange(await readPhoto(file))
      setError(null)
    } catch (caught) {
      setError(caught instanceof PhotoReadError ? caught.code : 'unreadable')
    }
  }

  return (
    <fieldset>
      <legend className="text-lg font-semibold">{t('photo.heading')}</legend>
      <div className="mt-3 flex items-start gap-3">
        <input
          id={toggleId}
          type="checkbox"
          checked={wanted}
          onChange={toggle}
          aria-describedby={adviceId}
          className="mt-0.5 size-5 shrink-0 accent-signal"
        />
        <div>
          <label htmlFor={toggleId} className="font-medium text-ink-50">
            {t('photo.toggle')}
          </label>
          <p id={adviceId} className="mt-1 text-sm text-ink-200">
            {t('photo.advice')}
          </p>
        </div>
      </div>

      {wanted && (
        <div className="mt-4 flex flex-wrap items-center gap-4 pl-8">
          {photo && (
            <img
              src={photo}
              alt={t('photo.alt')}
              className="h-24 w-[4.5rem] rounded-sm border border-ink-700 object-cover"
            />
          )}
          <div className="flex flex-wrap gap-2">
            <SecondaryButton aria-describedby={hintId} onClick={() => input.current?.click()}>
              {photo ? t('photo.change') : t('photo.choose')}
            </SecondaryButton>
            {photo && (
              <SecondaryButton onClick={() => onChange(null)}>{t('photo.remove')}</SecondaryButton>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => void choose(event)}
            data-testid="photo-file-input"
          />
          <p id={hintId} className="w-full text-xs text-ink-400">
            {t('photo.hint')}
          </p>
          <div aria-live="polite" className="w-full empty:hidden">
            {error && (
              <p role="alert" className="flex gap-2 text-sm text-ink-50">
                <span aria-hidden="true" className={severityStyle.critical.text}>
                  {severityStyle.critical.icon}
                </span>
                {t(`photo.errors.${error}`)}
              </p>
            )}
          </div>
        </div>
      )}
    </fieldset>
  )
}
