import { useRef, type ChangeEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Highlight } from '../../components/Highlight'
import { PrimaryButton } from '../../components/PrimaryButton'
import { UploadStatus } from '../upload/UploadStatus'
import { useResumeUpload } from '../upload/useResumeUpload'
import { LandingNav } from './LandingNav'
import { ScanPreview } from './ScanPreview'

const features = ['audit', 'tailoring'] as const
const steps = ['upload', 'report', 'tailor'] as const
const principles = ['noInvention', 'explained', 'noTraining', 'yourData'] as const

/** Two-digit step and card numbers: 01, 02, 03. */
function ordinal(index: number): string {
  return String(index + 1).padStart(2, '0')
}

/** Tags translators can use to color key words: `<hl>` for the promise, `<alert>` for the problem. */
const highlightTags = {
  hl: <Highlight />,
  alert: <Highlight tone="critical" />,
}

type RichKey =
  | 'hero.headline'
  | 'hero.intro'
  | 'problem.heading'
  | 'problem.body'
  | 'features.heading'
  | 'closing.heading'

/** A landing string that may contain highlight tags. */
function RichText({ i18nKey }: { i18nKey: RichKey }) {
  const { t } = useTranslation('landing')
  return <Trans t={t} i18nKey={i18nKey} components={highlightTags} />
}

const sectionHeading = 'text-2xl font-semibold tracking-tight text-balance sm:text-3xl'

type LandingScreenProps = {
  /** Opens the editor for the checked resume. */
  onEditResume?: () => void
  /** Opens the editor and tailors the checked resume to this job ad. */
  onTailorResume?: (jobAd: string) => void
}

export function LandingScreen({ onEditResume, onTailorResume }: LandingScreenProps) {
  const { t } = useTranslation('landing')
  const fileInput = useRef<HTMLInputElement>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const { state: uploadState, upload, deleteReport } = useResumeUpload()

  function handleUploadClick() {
    fileInput.current?.click()
  }

  function handleFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Clear the input so choosing the same file again still triggers a change.
    event.target.value = ''
    if (!file) return
    void upload(file)
    // The navbar and closing buttons are far from the status line: bring it into view.
    statusRef.current?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div id="top" className="min-h-screen bg-ink-950 bg-grid text-ink-50">
      <LandingNav onUploadClick={handleUploadClick} />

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
              <RichText i18nKey="hero.headline" />
            </h1>
            <p className="mt-6 max-w-xl text-lg text-ink-200">
              <RichText i18nKey="hero.intro" />
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <PrimaryButton withArrow onClick={handleUploadClick} aria-describedby="upload-hint">
                {t('uploadCta.label')}
              </PrimaryButton>
              <span id="upload-hint" className="font-mono text-sm text-ink-400">
                {t('uploadCta.hint')}
              </span>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={handleFileChosen}
              data-testid="resume-file-input"
            />
            <UploadStatus
              ref={statusRef}
              state={uploadState}
              onEdit={onEditResume}
              onTailor={onTailorResume}
              onDelete={deleteReport}
            />
          </div>
          <ScanPreview />
        </section>

        <section
          aria-labelledby="problem-heading"
          className="grid gap-6 border-t border-ink-700 py-12 lg:grid-cols-2 lg:gap-16 lg:py-20"
        >
          <h2 id="problem-heading" className={sectionHeading}>
            <RichText i18nKey="problem.heading" />
          </h2>
          <p className="text-lg text-ink-200"><RichText i18nKey="problem.body" /></p>
        </section>

        <section
          id="features"
          aria-labelledby="features-heading"
          className="scroll-mt-20 py-12 lg:py-20"
        >
          <h2 id="features-heading" className={sectionHeading}>
            <RichText i18nKey="features.heading" />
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

        <section
          id="how-it-works"
          aria-labelledby="steps-heading"
          className="scroll-mt-20 py-12 lg:py-20"
        >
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

        <section
          id="principles"
          aria-labelledby="principles-heading"
          className="scroll-mt-20 border-t border-ink-700 py-12"
        >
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
            <RichText i18nKey="closing.heading" />
          </h2>
          <PrimaryButton withArrow onClick={handleUploadClick} className="mt-8">
            {t('uploadCta.label')}
          </PrimaryButton>
        </section>
      </main>
    </div>
  )
}
