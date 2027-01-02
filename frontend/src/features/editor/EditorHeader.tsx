import type { Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { HomeLink } from '../../components/HomeLink'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { cn } from '../../utils/cn'
import type { ResumeDraft } from './draft'
import { resumeLanguages } from './language'
import { editorTabs, type EditorTab } from './places'
import type { EditorAction } from './review'
import { otherLanguage } from './versions'

type EditorHeaderProps = {
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
  tab: EditorTab
  onTab: (tab: EditorTab) => void
  onHome: () => void
  onBack: () => void
  onPrint: () => void
}

/** The editor's top bar: its tabs, the language version, and saving the PDF. Always in view. */
export function EditorHeader({ draft, dispatch, tab, onTab, onHome, onBack, onPrint }: EditorHeaderProps) {
  const { t } = useTranslation('editor')
  // The copy is the translated one, whichever of the two is open.
  const copy = draft.translation ? draft.language : otherLanguage(draft.language)

  return (
    <header className="sticky top-0 z-10 shrink-0 border-b border-ink-800 bg-ink-950 print:hidden">
      <div className="flex min-h-16 flex-wrap items-center gap-2 px-4 py-2 sm:px-6">
        <HomeLink onHome={onHome} />
        <nav
          aria-label={t('tabs.label')}
          className="order-last -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 lg:order-none lg:mx-auto lg:w-auto lg:px-0"
        >
          <ul className="flex w-max gap-1 rounded-md border border-ink-700 bg-ink-900 p-1">
            {editorTabs.map((option) => (
              <li key={option}>
                <button
                  type="button"
                  aria-current={option === tab ? 'page' : undefined}
                  onClick={() => onTab(option)}
                  className={cn(
                    'min-h-11 rounded-sm px-2 text-[0.8125rem] sm:px-3 sm:text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-signal motion-reduce:transition-none xl:px-4',
                    option === tab ? 'bg-ink-700 text-ink-50' : 'text-ink-200 hover:text-ink-50',
                  )}
                >
                  {option === 'copy'
                    ? t('tabs.copy', { language: t(`versions.languages.${copy}`) })
                    : option === 'tailor'
                      ? (
                          <>
                            {t('tabs.tailorShort')}
                            <span className="max-sm:sr-only"> {t('tabs.tailorRest')}</span>
                          </>
                        )
                      : t(`tabs.${option}`)}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          {draft.otherVersion && (
            <div
              role="group"
              aria-label={t('versions.pick')}
              className="flex overflow-hidden rounded-md border border-ink-700"
            >
              {resumeLanguages.map((language) => (
                <button
                  key={language}
                  type="button"
                  aria-label={t(`versions.languages.${language}`)}
                  aria-pressed={language === draft.language}
                  onClick={() => {
                    if (language !== draft.language) dispatch({ type: 'switchVersion' })
                  }}
                  className={cn(
                    'min-h-11 min-w-11 text-sm font-semibold uppercase focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal',
                    language === draft.language ? 'bg-ink-700 text-ink-50' : 'text-ink-400 hover:text-ink-50',
                  )}
                >
                  {language}
                </button>
              ))}
            </div>
          )}
          <SecondaryButton onClick={onBack} className="px-3">
            <span aria-hidden="true">←</span>
            <span className="xl:hidden">{t('backShort')}</span>
            <span className="hidden xl:inline">{t('back')}</span>
          </SecondaryButton>
          <PrimaryButton size="sm" onClick={onPrint}>
            <span className="xl:hidden">{t('printShort')}</span>
            <span className="hidden xl:inline">{t('print')}</span>
          </PrimaryButton>
        </div>
      </div>
    </header>
  )
}
