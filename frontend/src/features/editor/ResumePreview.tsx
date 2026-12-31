import { Fragment, useRef, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useElementWidth } from '../../hooks/useElementWidth'
import type { SectionKind } from '../../types/cv'
import { skillLine } from './content'
import { previewBlocks, type DraftEntry, type ResumeDraft } from './draft'

type ResumePreviewProps = {
  draft: ResumeDraft
  /** Texts to highlight: suggested rewrites that are shown but not accepted yet. */
  marked?: ReadonlySet<string>
}

/** Text of the resume, highlighted when it is one of the `marked` ones. */
function Text({ text, marked }: { text: string; marked?: ReadonlySet<string> }) {
  if (!marked?.has(text.trim())) return text
  return <mark className="rounded-[1pt] bg-lime-200 text-black">{text}</mark>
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
export function ResumePreview({ draft, marked }: ResumePreviewProps) {
  const { t } = useTranslation('editor')
  const frame = useRef<HTMLDivElement>(null)
  const width = useElementWidth(frame)
  const scale = width > 0 ? Math.min(1, width / A4_WIDTH_PX) : 1

  const [name, ...details] = draft.header
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const headline = details.find((line) => line === draft.headline?.trim())
  const contact = details.filter((line) => line !== headline)

  return (
    <div ref={frame}>
      <article
        aria-label={t('preview.label')}
        lang={draft.language}
        style={{ '--preview-scale': scale } as CSSProperties}
        className="min-h-[297mm] w-[210mm] bg-white p-[18mm] font-resume text-[10.5pt] leading-[1.35] text-black shadow-lg [zoom:var(--preview-scale)] print:min-h-0 print:w-auto print:p-0 print:shadow-none print:[zoom:1]"
      >
        <header className="flex items-start gap-[6mm]">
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
                      <Text text={line} marked={marked} />
                    </span>
                  </Fragment>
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

        {draft.sections.map((section) => {
          const blocks = previewBlocks(section.body)
          const titled = entrySections.has(section.kind)
          return (
            <section key={section.id} className="mt-[12pt]">
              <h3 className="break-after-avoid border-b-[0.75pt] border-resume-accent pb-[2pt] text-[11pt] font-bold tracking-[0.06em] text-resume-accent uppercase">
                {section.heading}
              </h3>
              {section.entries ? (
                section.entries.map((entry) => (
                  <PreviewEntry key={entry.id} entry={entry} marked={marked} />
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
                          <Text text={item} marked={marked} />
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
          )
        })}
      </article>
    </div>
  )
}

/** A line of skills with its label in bold: "Frontend: React, Redux". */
function SkillLine({ line }: { line: string }) {
  const end = line.indexOf(':') + 1
  return (
    <>
      <span className="font-bold">{line.slice(0, end)}</span>
      {line.slice(end)}
    </>
  )
}

/** A title in bold; anything after a "|" (a project's technologies) in regular type. */
function EntryTitle({ title }: { title: string }) {
  const bar = title.indexOf(' | ')
  if (bar === -1) return <span className="font-bold">{title}</span>
  return (
    <span>
      <span className="font-bold">{title.slice(0, bar)}</span>
      <span className="text-neutral-700">{title.slice(bar)}</span>
    </span>
  )
}

/** One job or school: title and dates on one line, then where, then the highlights. */
function PreviewEntry({ entry, marked }: { entry: DraftEntry; marked?: ReadonlySet<string> }) {
  const dates = [entry.start.trim(), entry.end.trim()].filter(Boolean).join(' – ')
  const where = [entry.organization.trim(), entry.location.trim()].filter(Boolean).join(', ')
  const bullets = entry.bullets
    .split('\n')
    .map((line) => line.trim().replace(/^[•\-–—*▪●◦·]\s+/, ''))
    .filter(Boolean)
  if (!entry.title.trim() && !where && !dates && bullets.length === 0) return null
  return (
    <div className="mt-[6pt]">
      <p className="flex break-after-avoid items-baseline justify-between gap-[4mm]">
        <EntryTitle title={entry.title} />
        {dates && <span className="shrink-0 text-[10pt]">{dates}</span>}
      </p>
      {where && <p className="break-after-avoid italic">{where}</p>}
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
