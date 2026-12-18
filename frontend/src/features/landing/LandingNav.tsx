import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '../../components/Logo'
import { PrimaryButton } from '../../components/PrimaryButton'
import { cn } from '../../utils/cn'

/** In-page sections the navbar links to; each id must exist on the landing screen. */
const landingSections = [
  { id: 'features', labelKey: 'nav.features' },
  { id: 'how-it-works', labelKey: 'nav.howItWorks' },
  { id: 'principles', labelKey: 'nav.principles' },
] as const

type LandingNavProps = {
  onUploadClick: () => void
}

const linkClasses =
  'rounded-sm text-sm text-ink-200 transition-colors hover:text-ink-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal motion-reduce:transition-none'

/**
 * Sticky landing-page header: logo, links to the page's sections, and an upload button.
 * On small screens the links fold into a disclosure menu.
 */
export function LandingNav({ onUploadClick }: LandingNavProps) {
  const { t } = useTranslation('landing')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuId = useId()

  useEffect(() => {
    if (!menuOpen) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  return (
    <header className="sticky top-0 z-10 border-b border-ink-800 bg-ink-950/90 backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-3 px-6 sm:px-10 md:gap-6">
        <a
          href="#top"
          className="-mx-2 flex min-h-11 items-center rounded-sm px-2 focus-visible:outline-2 focus-visible:outline-signal"
        >
          <Logo />
        </a>

        <nav aria-label={t('nav.label')} className="hidden md:block">
          <ul className="flex items-center gap-6">
            {landingSections.map(({ id, labelKey }) => (
              <li key={id}>
                <a href={`#${id}`} className={linkClasses}>
                  {t(labelKey)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <PrimaryButton size="sm" onClick={onUploadClick}>
            {t('uploadCta.label')}
          </PrimaryButton>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex size-11 items-center justify-center rounded-md text-ink-50 hover:bg-ink-800 focus-visible:outline-2 focus-visible:outline-signal md:hidden"
          >
            <span className="sr-only">{t('nav.menu')}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2">
              {menuOpen ? (
                <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      <nav
        id={menuId}
        aria-label={t('nav.label')}
        className={cn('border-t border-ink-800 md:hidden', !menuOpen && 'hidden')}
      >
        <ul className="mx-auto max-w-6xl px-6 py-2 sm:px-10">
          {landingSections.map(({ id, labelKey }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                onClick={() => setMenuOpen(false)}
                className={cn(linkClasses, 'flex min-h-11 items-center text-base')}
              >
                {t(labelKey)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}
