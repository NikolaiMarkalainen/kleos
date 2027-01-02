import { useEffect, useId, useRef, type ChangeEvent, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { improveCv } from '../../api/improve'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import { MAX_JOB_AD_CHARS, type JobKeyword, type JobMatch } from '../../types/improve'
import { cn } from '../../utils/cn'
import { canImprove, contentFromDraft, draftText, hasTerm, targetFieldId } from './content'
import { isSorted, type ResumeDraft } from './draft'
import { fieldClasses } from './fields'
import { uploadedFileFor } from '../upload/uploadedFile'
import { JOB_AD_FIELD_ID } from './fields'
import { JobAdField } from './JobAdField'
import { useGoTo } from './places'
import { ProposalReview } from './ProposalReview'
import {
  answersToSend,
  questionsWithAnswers,
  reviewFrom,
  type DraftAnswer,
  type EditorAction,
} from './review'
import { useOrganizeErrorText, type Organizer } from './useOrganize'

const knownErrors = [
  'ai_not_installed',
  'ai_not_signed_in',
  'ai_unavailable',
  'ai_busy',
  'ai_failed',
  'rate_limited',
  'no_text',
  'cv_too_long',
  'job_too_long',
  'answers_too_long',
] as const

type TailorPanelProps = {
  reportId: string
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
  organizer: Organizer
  /** Start tailoring when the panel opens: the user already asked for it on the report. */
  autoStart?: boolean
  onAutoStarted?: () => void
}

/**
 * Paste a job ad, see how well the resume matches it, and review suggested rewrites.
 * Works without a job ad too (general rewrites). One click does it all: a resume that isn't
 * sorted into fields yet is sorted first.
 */
export function TailorPanel({
  reportId,
  draft,
  dispatch,
  organizer,
  autoStart = false,
  onAutoStarted,
}: TailorPanelProps) {
  const { t } = useTranslation('editor')
  const { state, run, cancel } = useCancellableRequest()
  const organizeErrorText = useOrganizeErrorText()
  const fileInput = useRef<HTMLInputElement>(null)
  const file = uploadedFileFor(reportId)
  const jobAd = draft.jobAd ?? ''
  const organized = isSorted(draft)
  const review = draft.review
  const questions = questionsWithAnswers(draft)
  const tooLong = jobAd.length > MAX_JOB_AD_CHARS

  /** Asks for rewrites of `resume`: the draft, or what it became by sorting it just now. */
  function improve(resume: ResumeDraft) {
    const { content, targets } = contentFromDraft(resume)
    const ad = jobAd.trim() || null
    const answers = answersToSend(resume, targets)
    // The same ad is measured against the same keywords every time.
    const keywords = (ad && review?.jobAd === ad && review.jobMatch?.keywords) || []
    void run(
      (signal) =>
        improveCv(
          {
            content,
            ...(ad ? { jobDescription: ad } : {}),
            ...(answers.length > 0 ? { answers } : {}),
            ...(keywords.length > 0 ? { keywords } : {}),
          },
          signal,
        ),
      (improvement) => dispatch({ type: 'review', review: reviewFrom(improvement, targets, ad) }),
    )
  }

  async function sortAndImprove(pdf: File) {
    const sorted = await organizer.organize(pdf, 'tailor')
    if (sorted && canImprove(sorted)) improve(sorted)
  }

  function check() {
    if (tooLong) return
    if (organized) improve(draft)
    else if (file) void sortAndImprove(file)
    else fileInput.current?.click()
  }

  function fileChosen(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (chosen) void sortAndImprove(chosen)
  }

  // After a reload the PDF is gone: then the user has to choose it, so nothing can start.
  const startNow = useRef(() => {})
  useEffect(() => {
    startNow.current = () => {
      if (organized ? canImprove(draft) : file && !draft.translation) check()
    }
  })
  useEffect(() => {
    if (!autoStart) return
    // Deferred, so that React's development double mount doesn't start it twice.
    const timer = setTimeout(() => {
      onAutoStarted?.()
      startNow.current()
    })
    return () => clearTimeout(timer)
  }, [autoStart, onAutoStarted])

  const sorting = organizer.state.status === 'working'
  const sortError =
    organizer.state.status === 'failed' && organizer.startedBy === 'tailor'
      ? organizeErrorText(organizer.state.errorCode)
      : null
  const errorCode = state.status === 'failed' ? state.errorCode : tooLong ? 'job_too_long' : null
  const errorText =
    errorCode === null
      ? sortError
      : (knownErrors as readonly string[]).includes(errorCode)
        ? t(`tailor.errors.${errorCode as (typeof knownErrors)[number]}`)
        : t('tailor.errors.generic')

  return (
    <section
      aria-labelledby="editor-tailor-heading"
      className="rounded-md border border-signal/40 bg-ink-900 p-4"
    >
      <h2 id="editor-tailor-heading" className="text-lg font-semibold">
        {t('tailor.heading')}
      </h2>
      <p className="mt-1 text-sm text-ink-200">{t('tailor.intro')}</p>

      <JobAdField
        id={JOB_AD_FIELD_ID}
        label={t('tailor.jobAdLabel')}
        hint={t('tailor.jobAdHint')}
        value={jobAd}
        onChange={(text) => dispatch({ type: 'jobAd', text })}
      />

      <div aria-live="polite" className="mt-3 space-y-3">
        {errorText && (
          <p role="alert" className="flex gap-2 text-sm text-ink-50">
            <span aria-hidden="true" className={severityStyle.critical.text}>
              {severityStyle.critical.icon}
            </span>
            {errorText}
          </p>
        )}
        {sorting && organizer.startedBy === 'organize' ? (
          <p className="text-sm text-ink-200">{t('tailor.waitForOrganize')}</p>
        ) : !organized && draft.translation ? (
          <p className="text-sm text-ink-200">{t('tailor.needOrganize')}</p>
        ) : organized && !canImprove(draft) ? (
          <p className="text-sm text-ink-200">{t('tailor.nothingToImprove')}</p>
        ) : sorting || state.status === 'working' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink-700 border-t-signal motion-reduce:animate-none"
            />
            <p className="flex-1 text-sm text-ink-200">
              {sorting
                ? t('tailor.sorting')
                : jobAd.trim()
                  ? t('tailor.workingJob')
                  : t('tailor.working')}
            </p>
            <SecondaryButton onClick={sorting ? organizer.cancel : cancel}>
              {t('tailor.cancel')}
            </SecondaryButton>
          </div>
        ) : (
          <>
            {!organized && (
              <p className="text-sm text-ink-200">
                {file ? t('tailor.sortsFirst') : t('tailor.needFile')}
              </p>
            )}
            <PrimaryButton size="sm" withArrow onClick={check}>
              {!organized && !file
                ? t('tailor.chooseFile')
                : review
                  ? t('tailor.again')
                  : jobAd.trim()
                    ? t('tailor.button')
                    : t('tailor.buttonNoAd')}
            </PrimaryButton>
          </>
        )}
        {review && state.status !== 'working' && (review.jobAd ?? '') !== jobAd.trim() && (
          <p className="text-sm text-ink-200">{t('tailor.staleAd')}</p>
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={fileChosen}
        data-testid="tailor-file-input"
      />

      {review?.jobMatch && <MatchSummary match={review.jobMatch} draft={draft} />}
      {review && questions.length > 0 && (
        <Questions
          questions={questions}
          draft={draft}
          dispatch={dispatch}
          working={state.status === 'working'}
          error={errorText}
          onCheck={check}
        />
      )}
      {review && <ProposalReview review={review} draft={draft} dispatch={dispatch} />}
    </section>
  )
}

function scoreLevel(score: number) {
  return score >= 75 ? 'high' : score >= 50 ? 'medium' : 'low'
}

function MatchSummary({ match, draft }: { match: JobMatch; draft: ResumeDraft }) {
  const { t } = useTranslation('editor')
  const text = draftText(draft)
  const level = scoreLevel(match.score)
  const missing = (importance: JobKeyword['importance']) =>
    match.keywords.filter((k) => k.importance === importance && !k.found)
  const missingRequired = missing('required')
  const missingPreferred = missing('preferred')
  const respell = match.keywords.filter((k) => k.found && k.matchedAs)
  const found = match.keywords.filter((k) => k.found && !k.matchedAs)

  return (
    <section aria-labelledby="editor-match-heading" className="mt-5 border-t border-ink-700 pt-4">
      <h3 id="editor-match-heading" className="font-semibold">
        {t('tailor.match.heading')}
      </h3>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <p className="text-3xl font-semibold tabular-nums">{t('tailor.match.score', { score: match.score })}</p>
        <p className="font-medium">{t(`tailor.match.level.${level}`)}</p>
      </div>
      <div aria-hidden="true" className="mt-2 h-2 rounded-full bg-ink-700">
        <div
          className={cn(
            'h-2 rounded-full',
            level === 'high' ? 'bg-signal' : level === 'medium' ? 'bg-warning' : 'bg-critical',
          )}
          style={{ width: `${Math.max(2, Math.min(100, match.score))}%` }}
        />
      </div>
      <p className="mt-2 text-sm text-ink-200">{match.preferredTotal > 0
          ? t('tailor.match.explain', match)
          : t('tailor.match.explainRequired', match)}</p>
      <p className="mt-1 text-xs text-ink-400">{t('tailor.match.stale')}</p>

      {missingRequired.length > 0 && (
        <KeywordGroup
          heading={t('tailor.match.missingRequired')}
          hint={t('tailor.match.missingRequiredHint')}
          keywords={missingRequired}
          text={text}
          icon={severityStyle.critical}
        />
      )}
      {respell.length > 0 && (
        <div className="mt-4">
          <h4 className="text-sm font-semibold">{t('tailor.match.spelling')}</h4>
          <ul className="mt-2 space-y-2 text-sm">
            {respell.map((k) => (
              <li key={k.term} className="flex gap-2">
                <span aria-hidden="true" className={severityStyle.warning.text}>
                  {severityStyle.warning.icon}
                </span>
                <span>
                  {t('tailor.match.spellingItem', { term: k.term, matchedAs: k.matchedAs })}
                  {hasTerm(text, k.term) && <NowAdded />}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {missingPreferred.length > 0 && (
        <KeywordGroup
          heading={t('tailor.match.missingPreferred')}
          keywords={missingPreferred}
          text={text}
          icon={severityStyle.suggestion}
        />
      )}
      {found.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            {t('tailor.match.found', { count: found.length })}
          </summary>
          <ul className="flex flex-wrap gap-2">
            {found.map((k) => (
              <li key={k.term} className="rounded border border-ink-700 px-2 py-1">
                <span aria-hidden="true" className="text-signal">
                  ✓{' '}
                </span>
                {k.term}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function NowAdded() {
  const { t } = useTranslation('editor')
  return (
    <span className="ml-2 inline-flex gap-1 font-medium text-signal">
      <span aria-hidden="true">✓</span>
      {t('tailor.match.nowAdded')}
    </span>
  )
}

type KeywordGroupProps = {
  heading: string
  hint?: string
  keywords: JobKeyword[]
  text: string
  icon: { icon: string; text: string }
}

function KeywordGroup({ heading, hint, keywords, text, icon }: KeywordGroupProps) {
  const { t } = useTranslation('editor')
  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">{heading}</h4>
      {hint && <p className="mt-1 text-sm text-ink-200">{hint}</p>}
      <ul className="mt-2 space-y-1 text-sm">
        {keywords.map((k) => (
          <li key={k.term} className="flex flex-wrap items-baseline gap-x-2">
            <span aria-hidden="true" className={icon.text}>
              {icon.icon}
            </span>
            <span className="font-medium text-ink-50">{k.term}</span>
            <span className="text-xs text-ink-400">{t(`tailor.match.kinds.${k.kind}`)}</span>
            {hasTerm(text, k.term) && <NowAdded />}
          </li>
        ))}
      </ul>
    </div>
  )
}

type QuestionsProps = {
  questions: DraftAnswer[]
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
  /** A check is running. */
  working: boolean
  /** Why the last check failed; also announced at the top of the panel. */
  error: string | null
  /** Checks again with the answers. */
  onCheck: () => void
}

/** What the AI couldn't find in the resume, for the user to fill in. */
function Questions({ questions, draft, dispatch, working, error, onCheck }: QuestionsProps) {
  const { t } = useTranslation('editor')
  const answered = questions.some((q) => q.answer.trim())
  const isNew = (q: DraftAnswer) =>
    draft.review?.questions.some((asked) => asked.question === q.question) ?? false
  const asked = questions.filter(isNew)
  const earlier = questions.filter((q) => !isNew(q))
  return (
    <section aria-labelledby="editor-questions-heading" className="mt-5 border-t border-ink-700 pt-4">
      <h3 id="editor-questions-heading" className="font-semibold">
        {t('tailor.questions.heading')}
      </h3>
      <p className="mt-1 text-sm text-ink-200">{t('tailor.questions.intro')}</p>
      <QuestionFields questions={asked} draft={draft} dispatch={dispatch} />
      {earlier.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-ink-200 hover:text-ink-50">
            {t('tailor.questions.earlier', { count: earlier.length })}
          </summary>
          <QuestionFields questions={earlier} draft={draft} dispatch={dispatch} />
        </details>
      )}
      {error && !working && (
        <p className="mt-4 flex gap-2 text-sm text-ink-50">
          <span aria-hidden="true" className={severityStyle.critical.text}>
            {severityStyle.critical.icon}
          </span>
          {error}
        </p>
      )}
      {answered && (
        <PrimaryButton size="sm" className="mt-4" disabled={working} onClick={onCheck}>
          {working ? t('tailor.questions.updating') : t('tailor.questions.useAnswers')}
        </PrimaryButton>
      )}
    </section>
  )
}

function QuestionFields({
  questions,
  draft,
  dispatch,
}: Pick<QuestionsProps, 'questions' | 'draft' | 'dispatch'>) {
  const goTo = useGoTo()
  const { t } = useTranslation('editor')
  const baseId = useId()
  return (
    <ul className="mt-3 space-y-4">
      {questions.map((q, index) => {
        const fieldId = q.target ? targetFieldId(draft, q.target) : undefined
        const answerId = `${baseId}-${index}`
        return (
          <li key={q.question} className="text-sm">
            <label htmlFor={answerId} className="block text-ink-50">
              {q.question}
            </label>
            <textarea
              id={answerId}
              value={q.answer}
              rows={2}
              maxLength={500}
              onChange={(event) =>
                dispatch({ type: 'answer', question: q, text: event.target.value })
              }
              className={cn(fieldClasses, 'mt-2 resize-y leading-relaxed')}
            />
            {fieldId && (
              <SecondaryButton className="mt-2" onClick={() => goTo(fieldId)}>
                {t('tailor.questions.goTo')}
              </SecondaryButton>
            )}
          </li>
        )
      })}
    </ul>
  )
}
