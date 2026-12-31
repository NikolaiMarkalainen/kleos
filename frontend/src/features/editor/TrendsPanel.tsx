import type { Dispatch } from 'react'
import { useTranslation } from 'react-i18next'
import { findTrends } from '../../api/trends'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import type { SkillIdea } from '../../types/trends'
import { contentFromDraft, draftText, hasTerm } from './content'
import type { ResumeDraft } from './draft'
import { headingName } from './language'
import type { EditorAction } from './review'

const knownErrors = [
  'ai_not_installed',
  'ai_not_signed_in',
  'ai_unavailable',
  'ai_busy',
  'ai_failed',
  'rate_limited',
  'no_text',
] as const

type TrendsPanelProps = {
  draft: ResumeDraft
  dispatch: Dispatch<EditorAction>
}

/**
 * Skills in demand now that the resume lacks, each with its source. Shown apart from the
 * suggested rewrites: a skill is only added when the user says they have it.
 */
export function TrendsPanel({ draft, dispatch }: TrendsPanelProps) {
  const { t } = useTranslation('editor')
  const { state, run, cancel } = useCancellableRequest()
  if (!draft.sections.some((s) => s.entries)) return null

  const ideas = draft.trends
  const resumeText = draftText(draft)

  function search() {
    const { content } = contentFromDraft(draft)
    const jobKeywords = (draft.review?.jobMatch?.keywords ?? []).map((k) => k.term)
    void run(
      (signal) => findTrends({ content, ...(jobKeywords.length ? { jobKeywords } : {}) }, signal),
      (trends) => dispatch({ type: 'trends', ideas: trends.ideas }),
    )
  }

  const errorKey =
    state.status !== 'failed'
      ? null
      : ((knownErrors as readonly string[]).includes(state.errorCode)
          ? (state.errorCode as (typeof knownErrors)[number])
          : 'generic')

  return (
    <section
      aria-labelledby="editor-trends-heading"
      className="rounded-md border border-ink-700 bg-ink-900 p-4"
    >
      <h2 id="editor-trends-heading" className="text-lg font-semibold">
        {t('trends.heading')}
      </h2>
      <p className="mt-1 text-sm text-ink-200">{t('trends.intro')}</p>

      <div aria-live="polite" className="mt-3 space-y-3">
        {errorKey && (
          <p role="alert" className="flex gap-2 text-sm text-ink-50">
            <span aria-hidden="true" className={severityStyle.critical.text}>
              {severityStyle.critical.icon}
            </span>
            {t(`tailor.errors.${errorKey}`)}
          </p>
        )}
        {state.status === 'working' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink-700 border-t-signal motion-reduce:animate-none"
            />
            <p className="flex-1 text-sm text-ink-200">{t('trends.working')}</p>
            <SecondaryButton onClick={cancel}>{t('tailor.cancel')}</SecondaryButton>
          </div>
        ) : (
          <PrimaryButton size="sm" withArrow onClick={search}>
            {ideas ? t('trends.again') : t('trends.button')}
          </PrimaryButton>
        )}
        {ideas?.length === 0 && <p className="text-sm text-ink-200">{t('trends.none')}</p>}
      </div>

      {(['may_have', 'learn'] as const).map((fit) => {
        const group = (ideas ?? []).filter((idea) => idea.fit === fit)
        if (group.length === 0) return null
        return (
          <div key={fit} className="mt-5">
            <h3 className="text-sm font-semibold">{t(`trends.groups.${fit}`)}</h3>
            <ul className="mt-2 space-y-4">
              {group.map((idea) => (
                <Idea
                  key={idea.skill}
                  idea={idea}
                  added={hasTerm(resumeText, idea.skill)}
                  onAdd={() =>
                    dispatch({
                      type: 'addSkill',
                      skill: idea.skill,
                      heading: headingName('skills', draft.language),
                    })
                  }
                />
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

function Idea({ idea, added, onAdd }: { idea: SkillIdea; added: boolean; onAdd: () => void }) {
  const { t } = useTranslation('editor')
  return (
    <li className="border-l-2 border-ink-700 pl-3 text-sm">
      <p className="font-medium text-ink-50">{idea.skill}</p>
      <p className="mt-1 text-ink-200">{idea.reason}</p>
      <p className="mt-1 text-xs text-ink-400">
        {idea.relatedSkill && <>{t('trends.buildsOn', { skill: idea.relatedSkill })} </>}
        <a
          href={idea.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="break-words underline underline-offset-2 hover:text-ink-50"
        >
          {t('trends.source', { title: idea.sourceTitle || new URL(idea.sourceUrl).hostname })}
        </a>
      </p>
      {added ? (
        <p className="mt-2 text-signal">{t('trends.added')}</p>
      ) : (
        <SecondaryButton
          onClick={onAdd}
          aria-label={t('trends.addLabel', { skill: idea.skill })}
          className="mt-2"
        >
          {t('trends.add')}
        </SecondaryButton>
      )}
    </li>
  )
}
