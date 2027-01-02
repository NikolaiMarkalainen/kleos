import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { HomeLink } from '../../components/HomeLink'
import { PrimaryButton } from '../../components/PrimaryButton'
import { loadLastReport } from '../upload/lastReport'
import { EditorScreen } from './EditorScreen'
import { EDITOR_HEADING_ID } from './fields'

type EditorPageProps = {
  /** Back to the report on the home page. */
  onBack: () => void
  /** To the top of the home page. */
  onHome: () => void
  /** A job ad to start tailoring to as soon as the editor opens. */
  tailorTo?: string
  /** Tailoring to `tailorTo` has started, so it must not start again. */
  onTailorStarted?: () => void
}

/**
 * The `/edit` page: the editor for the resume checked last in this browser tab,
 * or a way back to the upload if there is none (a fresh tab, or storage turned off).
 */
export function EditorPage({ onBack, onHome, tailorTo, onTailorStarted }: EditorPageProps) {
  const { t } = useTranslation('editor')
  const report = loadLastReport()

  useEffect(() => {
    const previous = document.title
    document.title = t('pageTitle')
    // Like a page load: start at the top, and screen readers start at the heading.
    window.scrollTo({ top: 0, behavior: 'instant' })
    document.getElementById(EDITOR_HEADING_ID)?.focus()
    return () => {
      document.title = previous
    }
  }, [t])

  if (!report) {
    return (
      <div className="min-h-screen bg-ink-950 bg-grid text-ink-50">
        <header className="border-b border-ink-800">
          <div className="mx-auto flex min-h-16 max-w-6xl items-center px-6 sm:px-10">
            <HomeLink onHome={onHome} />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 pt-10 pb-16 sm:px-10">
          <h1
            id={EDITOR_HEADING_ID}
            tabIndex={-1}
            className="text-3xl font-semibold tracking-tight focus:outline-none sm:text-4xl"
          >
            {t('noResume.heading')}
          </h1>
          <p className="mt-3 max-w-2xl text-ink-200">{t('noResume.body')}</p>
          <PrimaryButton withArrow onClick={onBack} className="mt-6">
            {t('noResume.action')}
          </PrimaryButton>
        </main>
      </div>
    )
  }

  return (
    <EditorScreen
      key={report.id}
      reportId={report.id}
      fileName={report.fileName}
      report={report.result}
      onBack={onBack}
      onHome={onHome}
      tailorTo={tailorTo}
      onTailorStarted={onTailorStarted}
    />
  )
}
