import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { severityStyle } from '../../components/severity'
import { cn } from '../../utils/cn'
import type { ResumeDraft } from './draft'
import { checkHeader } from './headerCheck'
import type { Part } from './places'

type PartsNavProps = {
  draft: ResumeDraft
  part: Part | null
  onOpen: (part: Part | null) => void
  /** How many of the report's suggestions are still open. */
  open: number
}

/** The parts of the resume as a list: the way in for keyboards and small screens. */
export function PartsNav({ draft, part, onOpen, open }: PartsNavProps) {
  const { t } = useTranslation('editor')
  const issues = checkHeader(draft.header, draft.language, draft.headline).issues.length

  return (
    <nav aria-label={t('parts.label')}>
      <ul className="flex flex-wrap gap-1 lg:flex-col">
        <PartButton current={part === null} onClick={() => onOpen(null)}>
          {t('parts.overview')}
          {open > 0 && <ToCheck count={open} />}
        </PartButton>
        <PartButton current={part?.type === 'header'} onClick={() => onOpen({ type: 'header' })}>
          {t('parts.header')}
          {issues > 0 && <ToCheck count={issues} />}
        </PartButton>
        {draft.sections.map((section) => (
          <PartButton
            key={section.id}
            current={part?.type === 'section' && part.sectionId === section.id}
            onClick={() => onOpen({ type: 'section', sectionId: section.id })}
          >
            <span className="min-w-0 break-words">{section.heading}</span>
            {!section.standardHeading && <ToCheck count={1} />}
          </PartButton>
        ))}
      </ul>
    </nav>
  )
}

function ToCheck({ count }: { count: number }) {
  const { t } = useTranslation('editor')
  return (
    <span className={cn('shrink-0 text-xs tabular-nums lg:ml-auto', severityStyle.warning.text)}>
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{t('parts.toCheck', { count })}</span>
    </span>
  )
}

type PartButtonProps = { current: boolean; onClick: () => void; children: ReactNode }

function PartButton({ current, onClick, children }: PartButtonProps) {
  return (
    <li>
      <button
        type="button"
        aria-current={current ? 'true' : undefined}
        onClick={onClick}
        className={cn(
          'flex min-h-11 w-full items-center gap-2 rounded-md border px-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-signal motion-reduce:transition-none lg:border-transparent',
          current
            ? 'border-ink-700 bg-ink-700 font-semibold text-ink-50'
            : 'border-ink-700 text-ink-200 hover:bg-ink-800 hover:text-ink-50',
        )}
      >
        {children}
      </button>
    </li>
  )
}
