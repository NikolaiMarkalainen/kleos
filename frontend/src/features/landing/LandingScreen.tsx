import { useTranslation } from 'react-i18next'
import { PrimaryButton } from '../../components/PrimaryButton'
import { ScanPreview } from './ScanPreview'

const features = ['audit', 'tailoring'] as const
const steps = ['upload', 'report', 'tailor'] as const
const principles = ['noInvention', 'explained', 'noTraining', 'yourData'] as const

/** Two-digit step and card numbers: 01, 02, 03. */
function ordinal(index: number): string {
  return String(index + 1).padStart(2, '0')
}

const sectionHeading = 'text-2xl font-semibold tracking-tight text-balance sm:text-3xl'

export function LandingScreen() {
  const { t } = useTranslation('landing')
  const { t: tCommon } = useTranslation()

  function handleUploadClick() {
    // TODO: open the CV upload flow (PDF file picker, then send it via src/api/) once it exists.
  }

  return (
    <div className="min-h-screen bg-ink-950 bg-grid text-ink-50">
      <header className="mx-auto flex max-w-6xl items-center px-6 py-5 sm:px-10">
        <p className="flex items-center gap-2 font-mono text-sm font-medium">
          <span aria-hidden="true" className="size-2 rounded-full bg-signal" />
          {tCommon('app.title')}
        </p>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-16 sm:px-10 lg:pb-24">
        <section
          aria-labelledby="hero-heading"
          className="grid items-center gap-12 py-10 sm:py-16 lg:grid-cols-2 lg:gap-16 lg:py-24"
        >
          <div>
            <h1
              id="hero-heading"
              className="text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
            >
              {t('hero.headline')}
            </h1>
            <p className="mt-6 max-w-xl text-lg text-ink-200">{t('hero.intro')}</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <PrimaryButton withArrow onClick={handleUploadClick} aria-describedby="upload-hint">
                {t('uploadCta.label')}
              </PrimaryButton>
              <span id="upload-hint" className="font-mono text-sm text-ink-400">
                {t('uploadCta.hint')}
              </span>
            </div>
          </div>
          <ScanPreview />
        </section>

        <section
          aria-labelledby="problem-heading"
          className="grid gap-6 border-t border-ink-700 py-12 lg:grid-cols-2 lg:gap-16 lg:py-20"
        >
          <h2 id="problem-heading" className={sectionHeading}>
            {t('problem.heading')}
          </h2>
          <p className="text-lg text-ink-200">{t('problem.body')}</p>
        </section>

        <section aria-labelledby="features-heading" className="py-12 lg:py-20">
          <h2 id="features-heading" className={sectionHeading}>
            {t('features.heading')}
          </h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            {features.map((feature, index) => (
              <li key={feature}>
                <article className="h-full rounded-xl border border-ink-700 bg-ink-900 p-6 sm:p-8">
                  <p aria-hidden="true" className="font-mono text-sm text-signal">
                    {ordinal(index)}
                  </p>
                  <h3 className="mt-3 text-xl font-semibold">{t(`features.${feature}.title`)}</h3>
                  <p className="mt-1 font-medium text-ink-50">{t(`features.${feature}.subtitle`)}</p>
                  <p className="mt-3 text-ink-200">{t(`features.${feature}.body`)}</p>
                </article>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="steps-heading" className="py-12 lg:py-20">
          <h2 id="steps-heading" className={sectionHeading}>
            {t('steps.heading')}
          </h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-6">
            {steps.map((step, index) => (
              <li key={step} className="border-t border-ink-700 pt-5">
                <p aria-hidden="true" className="font-mono text-sm text-signal">
                  {ordinal(index)}
                </p>
                <h3 className="mt-2 text-lg font-semibold">{t(`steps.${step}.title`)}</h3>
                <p className="mt-1 text-ink-200">{t(`steps.${step}.body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="principles-heading" className="border-t border-ink-700 py-12">
          <h2
            id="principles-heading"
            className="font-mono text-xs tracking-widest text-ink-400 uppercase"
          >
            {t('principles.heading')}
          </h2>
          <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {principles.map((principle) => (
              <li key={principle} className="flex gap-2">
                <span aria-hidden="true" className="font-mono text-sm text-signal">
                  ›
                </span>
                <div>
                  <h3 className="font-mono text-sm font-medium text-ink-50">
                    {t(`principles.${principle}.title`)}
                  </h3>
                  <p className="mt-2 text-sm text-ink-200">{t(`principles.${principle}.body`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="closing-heading"
          className="rounded-xl border border-ink-700 bg-ink-900 px-6 py-12 text-center sm:px-10 sm:py-16"
        >
          <h2
            id="closing-heading"
            className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
          >
            {t('closing.heading')}
          </h2>
          <PrimaryButton withArrow onClick={handleUploadClick} className="mt-8">
            {t('uploadCta.label')}
          </PrimaryButton>
        </section>
      </main>
    </div>
  )
}
