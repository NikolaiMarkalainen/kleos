import { useId, useState, type Dispatch, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { describeRepos, listRepos } from '../../api/projects'
import { PrimaryButton } from '../../components/PrimaryButton'
import { SecondaryButton } from '../../components/SecondaryButton'
import { severityStyle } from '../../components/severity'
import { useCancellableRequest } from '../../hooks/useCancellableRequest'
import type { ProjectDescription, Repo } from '../../types/projects'
import { cn } from '../../utils/cn'
import type { DraftAction, DraftSection } from './draft'
import { fieldClasses, labelClasses } from './fields'
import { entryForRepo, parseGithubLink } from './github'
import type { ResumeLanguage } from './language'

/** As many as the server takes in one request. */
const MAX_REPOS = 6

const ownErrors = ['github_not_found', 'github_limited', 'github_failed'] as const
const aiErrors = [
  'ai_not_installed',
  'ai_not_signed_in',
  'ai_unavailable',
  'ai_busy',
  'rate_limited',
] as const

type GithubProjectsProps = {
  section: DraftSection
  language: ResumeLanguage
  /** The profile in the contact details, to start from. */
  profile: string
  dispatch: Dispatch<DraftAction>
}

/**
 * Finds projects by a GitHub link. A link to a repository is described right away; a profile
 * lists its repositories to choose from. The AI's text only goes in the resume once the user
 * has seen it, and they can edit it first.
 */
export function GithubProjects({ section, language, profile, dispatch }: GithubProjectsProps) {
  const { t } = useTranslation('editor')
  const { state, run, cancel } = useCancellableRequest()
  const headingId = useId()
  const linkId = useId()
  const hintId = useId()
  const [link, setLink] = useState(profile)
  const [badLink, setBadLink] = useState(false)
  const [writing, setWriting] = useState(false)
  const [repos, setRepos] = useState<Repo[] | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [found, setFound] = useState<ProjectDescription[]>([])
  const working = state.status === 'working'

  function describe(ids: string[]) {
    setWriting(true)
    void run(
      (signal) => describeRepos(ids, language, signal),
      ({ projects }) => {
        setFound((old) => [...projects, ...old.filter((o) => !projects.some((p) => p.id === o.id))])
        setPicked([])
      },
    )
  }

  function lookUp(event: FormEvent) {
    event.preventDefault()
    const parsed = parseGithubLink(link)
    setBadLink(parsed === null)
    if (!parsed) return
    setRepos(null)
    setPicked([])
    if (parsed.repo) describe([`${parsed.user}/${parsed.repo}`])
    else {
      setWriting(false)
      void run((signal) => listRepos(parsed.user, signal), setRepos)
    }
  }

  function errorText() {
    if (badLink) return t('github.errors.bad_link')
    if (state.status !== 'failed') return null
    const own = ownErrors.find((code) => code === state.errorCode)
    if (own) return t(`github.errors.${own}`)
    const ai = aiErrors.find((code) => code === state.errorCode)
    return ai ? t(`tailor.errors.${ai}`) : t('github.errors.generic')
  }
  const error = errorText()

  return (
    <section aria-labelledby={headingId} className="mt-4 rounded-md border border-signal/40 bg-ink-950 p-3">
      <h3 id={headingId} className="text-sm font-semibold">
        {t('github.heading')}
      </h3>
      <p className="mt-1 text-sm text-ink-200">{t('github.intro')}</p>

      <form onSubmit={lookUp} className="mt-3">
        <label htmlFor={linkId} className={labelClasses}>
          {t('github.link')}
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id={linkId}
            type="text"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            value={link}
            placeholder="github.com/jane/my-app"
            aria-describedby={hintId}
            aria-invalid={badLink || undefined}
            onChange={(event) => {
              setLink(event.target.value)
              setBadLink(false)
            }}
            className={cn(fieldClasses, 'min-h-11 min-w-48 flex-1')}
          />
          <PrimaryButton size="sm" type="submit" disabled={working || !link.trim()}>
            {t('github.find')}
          </PrimaryButton>
        </div>
        <p id={hintId} className="mt-1 text-xs text-ink-400">
          {t('github.hint')}
        </p>
      </form>

      <div aria-live="polite" className="empty:hidden">
        {error && (
          <p role="alert" className="mt-3 flex gap-2 text-sm text-ink-50">
            <span aria-hidden="true" className={severityStyle.critical.text}>
              {severityStyle.critical.icon}
            </span>
            {error}
          </p>
        )}
        {working && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink-700 border-t-signal motion-reduce:animate-none"
            />
            <p className="flex-1 text-sm text-ink-200">
              {writing ? t('github.writing') : t('github.looking')}
            </p>
            <SecondaryButton onClick={cancel}>{t('tailor.cancel')}</SecondaryButton>
          </div>
        )}
        {repos?.length === 0 && <p className="mt-3 text-sm text-ink-200">{t('github.none')}</p>}
      </div>

      {repos && repos.length > 0 && (
        <fieldset className="mt-4" disabled={working}>
          <legend className="text-sm font-medium">{t('github.choose', { max: MAX_REPOS })}</legend>
          <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto pr-1">
            {repos.map((repo) => {
              const checked = picked.includes(repo.id)
              return (
                <li key={repo.id}>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2 text-sm hover:bg-ink-900">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && picked.length >= MAX_REPOS}
                      onChange={() =>
                        setPicked(checked ? picked.filter((id) => id !== repo.id) : [...picked, repo.id])
                      }
                      className="mt-0.5 size-4 shrink-0 accent-signal"
                    />
                    <span className="min-w-0 break-words">
                      <span className="font-medium text-ink-50">{repo.name}</span>
                      {repo.language && <span className="text-ink-400"> · {repo.language}</span>}
                      {entryForRepo(section, repo.id, repo.name) && (
                        <span className="text-signal"> · {t('github.inResume')}</span>
                      )}
                      {repo.description && <span className="block text-ink-200">{repo.description}</span>}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          <PrimaryButton
            size="sm"
            className="mt-3"
            disabled={picked.length === 0 || working}
            onClick={() => describe(picked)}
          >
            {t('github.write', { count: picked.length })}
          </PrimaryButton>
        </fieldset>
      )}

      {found.length > 0 && (
        <ul aria-label={t('github.results')} className="mt-4 space-y-3">
          {found.map((project) => (
            <Found
              key={project.id}
              project={project}
              section={section}
              dispatch={dispatch}
              onDone={() => setFound(found.filter((p) => p.id !== project.id))}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

type FoundProps = {
  project: ProjectDescription
  section: DraftSection
  dispatch: Dispatch<DraftAction>
  onDone: () => void
}

/** One description to check: edit it, then add it, put it in place of an old one, or skip it. */
function Found({ project, section, dispatch, onDone }: FoundProps) {
  const { t } = useTranslation('editor')
  const titleId = useId()
  const textId = useId()
  const [title, setTitle] = useState(
    [project.name, project.technologies.join(', ')].filter(Boolean).join(' | '),
  )
  const [text, setText] = useState(project.highlights.join('\n'))
  const existing = entryForRepo(section, project.id, project.name)

  function add(replace?: string) {
    dispatch({
      type: 'addProject',
      sectionId: section.id,
      project: { title: title.trim(), organization: `github.com/${project.id}`, bullets: text.trim() },
      replace,
    })
    onDone()
  }

  return (
    <li className="rounded-md border border-ink-700 bg-ink-900 p-3">
      <label htmlFor={titleId} className={labelClasses}>
        {t('entries.fields.projects.title')}
      </label>
      <input
        id={titleId}
        type="text"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        className={cn(fieldClasses, 'mt-1 min-h-11')}
      />
      <label htmlFor={textId} className={cn(labelClasses, 'mt-3')}>
        {t('github.suggested')}
      </label>
      <textarea
        id={textId}
        value={text}
        rows={4}
        onChange={(event) => setText(event.target.value)}
        className={cn(fieldClasses, 'mt-1 min-h-16 resize-y leading-relaxed field-sizing-content')}
      />
      {project.toCheck.length > 0 && (
        <p className="mt-2 flex gap-2 text-sm text-ink-50">
          <span aria-hidden="true" className={severityStyle.warning.text}>
            {severityStyle.warning.icon}
          </span>
          {t('github.toCheck', { terms: project.toCheck.join(', ') })}
        </p>
      )}
      {existing?.bullets.trim() && (
        <div className="mt-3 text-sm text-ink-200">
          <p className="font-medium">{t('github.now')}</p>
          <p className="mt-1 whitespace-pre-line text-ink-400">{existing.bullets}</p>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {existing && (
          <PrimaryButton size="sm" onClick={() => add(existing.id)}>
            {t('github.replace')}
          </PrimaryButton>
        )}
        {existing ? (
          <SecondaryButton onClick={() => add()}>{t('github.addNew')}</SecondaryButton>
        ) : (
          <PrimaryButton size="sm" onClick={() => add()}>
            {t('github.add')}
          </PrimaryButton>
        )}
        <SecondaryButton onClick={onDone}>{t('github.skip')}</SecondaryButton>
      </div>
    </li>
  )
}
