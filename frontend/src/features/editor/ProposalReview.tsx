import { useId, useState, type Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { cn } from '../../utils/cn'
import { diffSide, wordDiff, type DiffPart } from '../../utils/wordDiff'
import type { ResumeDraft } from './draft'
import { fieldClasses, REVIEW_HEADING_ID } from './fields'
import { canApply, type EditorAction, type ReviewItem, type TailorReview } from './review'

type ProposalReviewProps = {
  review: TailorReview
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
}

/** Each proposed rewrite next to the text it replaces, to accept, edit or reject. */
export function ProposalReview({ review, draft, dispatch }: ProposalReviewProps) {
  const { t } = useTranslation('editor')
  const total = review.items.length
  const done = review.items.filter((i) => i.status !== 'open').length

  return (
    <section aria-labelledby={REVIEW_HEADING_ID} className="mt-5 border-t border-ink-700 pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={REVIEW_HEADING_ID} tabIndex={-1} className="font-semibold focus:outline-none">
          {t('tailor.review.heading')}
        </h3>
        {total > 0 && (
          <p className={cn('font-mono text-xs', done === total ? 'text-signal' : 'text-ink-400')}>
            {t('tailor.review.progress', { done, total })}
          </p>
        )}
      </div>
      {total === 0 ? (
        <p className="mt-1 text-sm text-ink-200">{t('tailor.review.none')}</p>
      ) : (
        <p className="mt-1 text-sm text-ink-200">{t('tailor.review.intro')}</p>
      )}
      {review.heldBack > 0 && (
        <p className="mt-1 text-sm text-ink-200">
          {t('tailor.review.heldBack', { count: review.heldBack })}
        </p>
      )}
      <ol className="mt-3 space-y-3">
        {review.items.map((item) => (
          <ProposalCard key={item.id} item={item} draft={draft} dispatch={dispatch} />
        ))}
      </ol>
    </section>
  )
}

function whereLabel(item: ReviewItem, draft: ResumeDraft, t: ReturnType<typeof useTranslation<'editor'>>['t']) {
  const target = item.target
  if (target?.type === 'headline') return t('tailor.review.where.headline')
  if (target?.type === 'summary') {
    return item.original === null ? t('tailor.review.where.summaryNew') : t('tailor.review.where.summary')
  }
  if (target?.type === 'bullet') {
    const entry = draft.sections
      .find((s) => s.id === target.sectionId)
      ?.entries?.find((e) => e.id === target.entryId)
    const name = [entry?.title, entry?.organization].filter(Boolean).join(', ')
    if (name) return t('tailor.review.where.bullet', { entry: name })
  }
  return t('tailor.review.where.unknown')
}

function DiffText({ parts }: { parts: DiffPart[] }) {
  return parts.map((part, index) => {
    if (part.change === 'same') return <span key={index}>{part.text}</span>
    // Mark the words only, not the space after them.
    const words = part.text.trimEnd()
    const space = part.text.slice(words.length)
    const mark =
      part.change === 'removed' ? (
        <del className="bg-critical/15 text-ink-50 decoration-critical decoration-2">{words}</del>
      ) : (
        <ins className="bg-signal/15 text-ink-50 underline decoration-signal decoration-2 underline-offset-2">
          {words}
        </ins>
      )
    return (
      <span key={index}>
        {mark}
        {space}
      </span>
    )
  })
}

type ProposalCardProps = {
  item: ReviewItem
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
}

function ProposalCard({ item, draft, dispatch }: ProposalCardProps) {
  const { t } = useTranslation('editor')
  const [editing, setEditing] = useState<string | null>(null)
  const titleId = useId()
  const editId = useId()
  const where = whereLabel(item, draft, t)
  const parts = wordDiff(item.original ?? '', item.applied ?? item.proposed)
  const applicable = item.status === 'open' && canApply(draft, item)

  if (item.status !== 'open') {
    const accepted = item.status === 'accepted'
    return (
      <li
        aria-labelledby={titleId}
        className="flex flex-wrap items-start gap-3 rounded-md border border-ink-700 p-3 text-sm"
      >
        <div className="min-w-0 flex-1">
          <p id={titleId} className="font-medium text-ink-50">
            {where}
          </p>
          <p className="mt-1 flex gap-2 text-ink-200">
            <span aria-hidden="true" className={accepted ? 'text-signal' : 'text-ink-400'}>
              {accepted ? '✓' : '✕'}
            </span>
            <span>
              <span className="font-medium text-ink-50">
                {accepted ? t('tailor.review.accepted') : t('tailor.review.rejected')}:
              </span>{' '}
              {accepted ? item.applied : (item.original ?? item.proposed)}
            </span>
          </p>
        </div>
        <SecondaryButton
          aria-label={`${t('tailor.review.undo')}: ${where}`}
          onClick={() => dispatch({ type: 'undoReview', id: item.id })}
        >
          {t('tailor.review.undo')}
        </SecondaryButton>
      </li>
    )
  }

  return (
    <li aria-labelledby={titleId} className="rounded-md border border-ink-700 bg-ink-950 p-3 text-sm">
      <p id={titleId} className="font-medium text-ink-50">
        {where}
      </p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="font-mono text-xs tracking-widest text-ink-400 uppercase">
            {t('tailor.review.now')}
          </p>
          <p className="mt-1 break-words text-ink-200">
            {item.original === null ? (
              <span className="italic">{t('tailor.review.nowEmpty')}</span>
            ) : (
              <DiffText parts={diffSide(parts, 'before')} />
            )}
          </p>
        </div>
        <div className="min-w-0">
          <p className="font-mono text-xs tracking-widest text-ink-400 uppercase">
            {t('tailor.review.suggested')}
          </p>
          <p className="mt-1 break-words text-ink-200">
            <DiffText parts={diffSide(parts, 'after')} />
          </p>
        </div>
      </div>
      <p className="mt-2 text-ink-200">
        <span className="font-medium text-ink-50">{t('tailor.review.why')}</span> {item.reason}
      </p>

      {editing !== null ? (
        <div className="mt-3">
          <label
            htmlFor={editId}
            className="block font-mono text-xs tracking-widest text-ink-400 uppercase"
          >
            {t('tailor.review.yourVersion')}
          </label>
          <textarea
            id={editId}
            value={editing}
            rows={3}
            autoFocus
            onChange={(event) => setEditing(event.target.value)}
            className={cn(fieldClasses, 'mt-1 min-h-20 resize-y leading-relaxed field-sizing-content')}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <PrimaryButton
              size="sm"
              onClick={() => {
                dispatch({ type: 'accept', id: item.id, text: editing })
                setEditing(null)
              }}
            >
              {t('tailor.review.saveEdit')}
            </PrimaryButton>
            <SecondaryButton onClick={() => setEditing(null)}>
              {t('tailor.review.cancelEdit')}
            </SecondaryButton>
          </div>
        </div>
      ) : (
        <>
          {!applicable && <p className="mt-2 text-ink-200">{t('tailor.review.changed')}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {applicable && (
              <>
                <PrimaryButton
                  size="sm"
                  aria-label={`${t('tailor.review.accept')}: ${where}`}
                  onClick={() => dispatch({ type: 'accept', id: item.id, text: item.proposed })}
                >
                  {t('tailor.review.accept')}
                </PrimaryButton>
                <SecondaryButton
                  aria-label={`${t('tailor.review.edit')}: ${where}`}
                  onClick={() => setEditing(item.proposed)}
                >
                  {t('tailor.review.edit')}
                </SecondaryButton>
              </>
            )}
            <SecondaryButton
              aria-label={`${t('tailor.review.reject')}: ${where}`}
              onClick={() => dispatch({ type: 'reject', id: item.id })}
            >
              {t('tailor.review.reject')}
            </SecondaryButton>
          </div>
        </>
      )}
    </li>
  )
}
