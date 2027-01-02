import { useTranslation } from 'react-i18next'

/** The Kleos wordmark: a signal dot and the product name in mono. Text only: see HomeLink for the link. */
export function Logo() {
  const { t } = useTranslation()
  return (
    <span className="flex items-center gap-2 font-mono text-sm font-medium">
      <span aria-hidden="true" className="size-2 rounded-full bg-signal" />
      {t('app.title')}
    </span>
  )
}
