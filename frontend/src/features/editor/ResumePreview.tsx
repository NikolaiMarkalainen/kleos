import { Fragment, useRef, type CSSProperties, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useElementWidth } from '../../hooks/useElementWidth'
import type { SectionKind } from '../../types/cv'
import { cn } from '../../utils/cn'
import { linkHref } from '../../utils/linkHref'
import type { MissingParts } from './additions'
import { skillLine } from './content'
import { SkillLine } from './SkillLine'
import { headingName } from './language'
import { insertIndex, previewBlocks, type DraftEntry, type ResumeDraft, type StandardKind } from './draft'
import { samePart, type Part } from './places'

type ResumePreviewProps = {
  draft: ResumeDraft
  /** Texts to highlight: suggested rewrites that are shown but not accepted yet. */
  marked?: ReadonlySet<string>
  /** What the resume lacks: outlined where it would go, on screen only. */
  missing?: MissingParts
  /** Makes every part clickable. The parts list does the same for keyboards. */
  onSelect?: (part: Part) => void
  /** The part whose fields are open, outlined on screen. */
  selected?: Part | null
  /** Adds a missing section when its outline is clicked. */
  onAdd?: (kind: StandardKind) => void
}

/** A clickable part: outlined under the pointer (the innermost one only) and while open. */
const partClasses =
  'rounded-[2pt] outline-offset-[3pt] outline-signal-dim not-print:cursor-pointer not-print:data-selected:bg-lime-50 not-print:data-selected:outline-2 not-print:[&:hover:not(:has([data-part]:hover))]:outline-2'

/** An outline for something that isn't in the resume. Never printed, and not read as its text. */
const gapClasses =
  'rounded-[2pt] border border-dashed border-lime-700 bg-lime-50 text-lime-900 print:hidden'

/** Text of the resume, highlighted when it is one of the `marked` ones. */
function Text({ text, marked }: { text: string; marked?: ReadonlySet<string> }) {
  if (!marked?.has(text.trim())) return text
  return <mark className="rounded-[1pt] bg-lime-200 text-black">{text}</mark>
}

/** `children` as a link that also works in the PDF, when there is somewhere to link to. */
function MaybeLink({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return children
  return (
    <a href={href} target="_blank" rel="noreferrer" className="hover:underline">
      {children}
    </a>
  )
}

/** Sections made of entries (title line first, then details); their first lines are bold. */
const entrySections: ReadonlySet<SectionKind> = new Set([
  'experience',
  'education',
  'projects',
  'volunteering',
  'certifications',
  'awards',
  'other',
])

/** Width of an A4 page in CSS pixels (210 mm at 96 dpi). */
const A4_WIDTH_PX = (210 / 25.4) * 96

/**
 * The resume as it prints: an A4 page laid out in points, scaled down to fit the column,
 * so the preview breaks lines exactly like the PDF.
 *
 * Built to what applicant tracking systems read well: one column, a standard font,
 * name and contact details in the body (not a page header), standard headings, plain
 * bullets and real text. The optional photo sits beside the name, after it in reading order.
 */
export function ResumePreview({
  draft,
  marked,
  missing,
  onSelect,
  selected = null,
  onAdd,
}: ResumePreviewProps) {
  const { t } = useTranslation('editor')
  const { t: tUpload } = useTranslation('upload')
  const frame = useRef<HTMLDivElement>(null)
  const width = useElementWidth(frame)
  const scale = width > 0 ? Math.min(1, width / A4_WIDTH_PX) : 1

  const [name, ...details] = draft.header
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const headline = details.find((line) => line === draft.headline?.trim())
  const contact = details.filter((line) => line !== headline)

  /** What makes an element a clickable part. */
  const partProps = (part: Part, className?: string) =>
    onSelect
      ? {
          'data-part': JSON.stringify(part),
          'data-selected': samePart(part, selected) || undefined,
          className: cn(className, partClasses),
        }
      : { className }

  function handleClick(event: MouseEvent<HTMLElement>) {
    if (!onSelect || !(event.target instanceof Element)) return
    // Links still open the usual way with Ctrl or a middle click.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    const gap = event.target.closest<HTMLElement>('[data-add]')
    if (gap) {
      onAdd?.(gap.dataset.add as StandardKind)
      return
    }
    const part = event.target.closest<HTMLElement>('[data-part]')
    if (!part) return
    event.preventDefault()
    onSelect(JSON.parse(part.dataset.part!) as Part)
  }

  /** Outlines of the missing sections that belong right before section `index`. */
  const gapsAt = (index: number) =>
    missing?.sections
      .filter((kind) => insertIndex(draft.sections, kind) === index)
      .map((kind) => (
        <p
          key={kind}
          aria-hidden="true"
          data-testid="missing-section"
          data-add={onAdd && kind}
          className={cn('mt-[12pt] px-[4pt] py-[3pt] text-[11pt] font-bold', onAdd && 'cursor-pointer', gapClasses)}
        >
          + {headingName(kind, draft.language)}
        </p>
      ))

  return (
    <div ref={frame} className="mx-auto max-w-[210mm] print:max-w-none">
      <article
        aria-label={t('preview.label')}
        lang={draft.language}
        onClick={handleClick}
        style={{ '--preview-scale': scale } as CSSProperties}
        className="min-h-[297mm] w-[210mm] bg-white p-[18mm] font-resume text-[10.5pt] leading-[1.35] text-black shadow-lg [zoom:var(--preview-scale)] print:min-h-0 print:w-auto print:p-0 print:shadow-none print:[zoom:1]"
      >
        <header {...partProps({ type: 'header' }, 'flex items-start gap-[6mm]')}>
          <div className="min-w-0 flex-1">
            {name && <p className="text-[22pt] leading-tight font-bold text-resume-accent">{name}</p>}
            {headline && (
              <p className="mt-[1pt] text-[12pt]">
                <Text text={headline} marked={marked} />
              </p>
            )}
            {contact.length > 0 && (
              <p className="mt-[3pt] text-[10pt] text-neutral-700">
                {contact.map((line, i) => (
                  <Fragment key={i}>
                    {i > 0 && '  |  '}
                    <span className="inline-block">
                      <MaybeLink href={linkHref(line)}>
                        <Text text={line} marked={marked} />
                      </MaybeLink>
                    </span>
                  </Fragment>
                ))}
              </p>
            )}
            {missing && missing.contact.length > 0 && (
              <p
                aria-hidden="true"
                data-testid="missing-contact"
                className="mt-[4pt] flex flex-wrap gap-[4pt] text-[10pt] print:hidden"
              >
                {missing.contact.map((field) => (
                  <span key={field} className={`px-[4pt] ${gapClasses}`}>
                    + {tUpload(`contactFields.${field}`)}
                  </span>
                ))}
              </p>
            )}
          </div>
          {draft.photo && (
            <img
              src={draft.photo}
              alt={t('photo.alt')}
              className="h-[36mm] w-[28mm] shrink-0 object-cover"
            />
          )}
        </header>

        {draft.sections.map((section, sectionIndex) => {
          const blocks = previewBlocks(section.body)
          const titled = entrySections.has(section.kind)
          return (
            <Fragment key={section.id}>
            {gapsAt(sectionIndex)}
            <section {...partProps({ type: 'section', sectionId: section.id }, 'mt-[12pt]')}>
              <h3 className="break-after-avoid border-b-[0.75pt] border-resume-accent pb-[2pt] text-[11pt] font-bold tracking-[0.06em] text-resume-accent uppercase">
                {section.heading}
              </h3>
              {section.entries ? (
                section.entries.map((entry) => (
                  <PreviewEntry
                    key={entry.id}
                    entry={entry}
                    marked={marked}
                    showEmpty={onSelect !== undefined}
                    partProps={partProps(
                      { type: 'section', sectionId: section.id, entryId: entry.id },
                      'mt-[6pt]',
                    )}
                  />
                ))
              ) : blocks.length === 0 ? (
                <p className="mt-[4pt] text-neutral-500 italic print:hidden">
                  {t('preview.emptySection')}
                </p>
              ) : (
                blocks.map((block, index) =>
                  block.type === 'list' ? (
                    <ul
                      key={index}
                      className="mt-[2pt] list-disc space-y-[1pt] pl-[5mm] marker:text-neutral-700"
                    >
                      {block.items.map((item, i) => (
                        <li key={i} className="break-inside-avoid">
                          {section.kind === 'skills' && skillLine(item).label ? (
                            <SkillLine line={item} />
                          ) : (
                            <Text text={item} marked={marked} />
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p key={index} className="mt-[6pt] break-inside-avoid">
                      {block.lines.map((line, i) => (
                        <span key={i} className={titled && i === 0 ? 'block font-bold' : 'block'}>
                          {section.kind === 'skills' && skillLine(line).label ? (
                            <SkillLine line={line} />
                          ) : (
                            <Text text={line} marked={marked} />
                          )}
                        </span>
                      ))}
                    </p>
                  ),
                )
              )}
            </section>
            </Fragment>
          )
        })}
        {gapsAt(draft.sections.length)}
      </article>
    </div>
  )
}

/** A title in bold; anything after a "|" (a project's technologies) in regular type. */
function EntryTitle({ title, href }: { title: string; href?: string }) {
  const bar = title.indexOf(' | ')
  if (bar === -1) return (
      <span className="font-bold">
        <MaybeLink href={href}>{title}</MaybeLink>
      </span>
    )
  return (
    <span>
      <span className="font-bold">
        <MaybeLink href={href}>{title.slice(0, bar)}</MaybeLink>
      </span>
      <span className="text-neutral-700">{title.slice(bar)}</span>
    </span>
  )
}

type PreviewEntryProps = {
  entry: DraftEntry
  marked?: ReadonlySet<string>
  /** Say so when nothing is filled in yet, on screen only. */
  showEmpty: boolean
  partProps: HTMLAttributes<HTMLDivElement>
}

/** One job or school: title and dates on one line, then where, then the highlights. */
function PreviewEntry({ entry, marked, showEmpty, partProps }: PreviewEntryProps) {
  const { t } = useTranslation('editor')
  const dates = [entry.start.trim(), entry.end.trim()].filter(Boolean).join(' – ')
  const where = [entry.organization.trim(), entry.location.trim()].filter(Boolean).join(', ')
  // A project's address: its name links there too.
  const href = linkHref(entry.organization)
  const bullets = entry.bullets
    .split('\n')
    .map((line) => line.trim().replace(/^[•\-–—*▪●◦·]\s+/, ''))
    .filter(Boolean)
  if (!entry.title.trim() && !where && !dates && bullets.length === 0) {
    return showEmpty ? (
      <div {...partProps}>
        <p className="text-neutral-500 italic print:hidden">{t('preview.emptySection')}</p>
      </div>
    ) : null
  }
  return (
    <div {...partProps}>
      <p className="flex break-after-avoid items-baseline justify-between gap-[4mm]">
        <EntryTitle title={entry.title} href={href} />
        {dates && <span className="shrink-0 text-[10pt]">{dates}</span>}
      </p>
      {where && <p className="break-after-avoid italic">
          <MaybeLink href={linkHref(where)}>{where}</MaybeLink>
        </p>}
      {bullets.length > 0 && (
        <ul className="mt-[2pt] list-disc space-y-[1pt] pl-[5mm] marker:text-neutral-700">
          {bullets.map((bullet, i) => (
            <li key={i} className="break-inside-avoid">
              <Text text={bullet} marked={marked} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
