import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '../../components/SecondaryButton'

type DeleteReportProps = {
  onDelete: () => void
}

/**
 * "Delete report", with an inline confirmation: deleting also drops the editor's draft,
 * and it cannot be undone.
 */
export function DeleteReport({ onDelete }: DeleteReportProps) {
  const { t } = useTranslation('upload')
  const [confirming, setConfirming] = useState(false)
  const confirmRef = useRef<HTMLParagraphElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)

  useEffect(() => {
    // Move focus with the change, so keyboard and screen reader users follow it.
    if (confirming) confirmRef.current?.focus()
    else if (wasConfirming.current) deleteRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  if (!confirming) {
    return (
      <SecondaryButton ref={deleteRef} onClick={() => setConfirming(true)}>
        {t('delete.button')}
      </SecondaryButton>
    )
  }

  return (
    <div className="w-full rounded-md border border-critical/50 bg-critical/5 p-4">
      <p ref={confirmRef} tabIndex={-1} className="text-sm text-ink-50 focus:outline-none">
        {t('delete.confirm')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <SecondaryButton
          onClick={onDelete}
          className="border-critical text-critical hover:border-critical hover:bg-critical/10"
        >
          {t('delete.yes')}
        </SecondaryButton>
        <SecondaryButton onClick={() => setConfirming(false)}>{t('delete.cancel')}</SecondaryButton>
      </div>
    </div>
  )
}
