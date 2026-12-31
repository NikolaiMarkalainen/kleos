import type { SectionKind } from '../../types/cv'
import type { CvContent, Extraction } from '../../types/extract'
import {
  newId,
  type DraftEntry,
  type DraftSection,
  type EntryFinding,
  type ResumeDraft,
} from './draft'
import { headingName } from './language'

/** Sections made of entries in `CvContent`, with how each maps onto an entry's fields. */
const entryLists = {
  experience: (content: CvContent) =>
    content.experience.map((e) => ({
      title: e.title,
      organization: e.employer,
      location: e.location,
      start: e.start,
      end: e.end,
      bullets: e.highlights,
    })),
  education: (content: CvContent) =>
    content.education.map((e) => ({
      title: e.qualification,
      organization: e.institution,
      location: e.location,
      start: e.start,
      end: e.end,
      bullets: e.details,
    })),
  projects: (content: CvContent) =>
    content.projects.map((p) => ({
      title: p.name,
      organization: p.link,
      location: null,
      start: null,
      end: null,
      bullets: p.highlights,
    })),
  certifications: (content: CvContent) =>
    content.certifications.map((c) => ({
      title: c.name,
      organization: c.issuer,
      location: null,
      start: null,
      end: c.date,
      bullets: [],
    })),
} as const

type EntryKind = keyof typeof entryLists

/** Where `content` keeps each entry kind's bullets, as `findings[].path` names them. */
const bulletField: Record<EntryKind, string> = {
  experience: 'highlights',
  education: 'details',
  projects: 'highlights',
  certifications: '',
}

const text = (value: string | null | undefined) => value?.trim() ?? ''

/** The skills as text: one line per group ("Frontend: React, Redux"), then any others. */
function skillsBody(content: CvContent) {
  const groups = content.skillGroups ?? []
  const grouped = new Set(groups.flatMap((g) => g.skills.map((skill) => text(skill).toLowerCase())))
  const others = content.skills.map(text).filter((skill) => !grouped.has(skill.toLowerCase()))
  return [
    ...groups.map((g) => [text(g.name), g.skills.map(text).join(', ')].filter(Boolean).join(': ')),
    others.join(', '),
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Turns the AI's organized resume into a draft: header lines, then sections in the usual
 * order, jobs and schools as entries. Headings follow the draft's language. Everything is the
 * resume's own text (the backend removed anything else). The photo, language, job ad and
 * "done" marks carry over from `previous`.
 */
export function draftFromExtraction(extraction: Extraction, previous: ResumeDraft): ResumeDraft {
  const { content } = extraction
  const language = previous.language
  const sections: DraftSection[] = []
  const entryIds = new Map<string, string>()
  const sectionIds = new Map<string, string>()

  function addSection(kind: SectionKind, fields: Partial<DraftSection>, heading?: string) {
    // A section the PDF had keeps its origin, so heading findings still know it.
    const before = previous.sections.find((s) =>
      heading === undefined
        ? s.kind === kind
        : s.heading.trim().toLowerCase() === heading.trim().toLowerCase(),
    )
    const section: DraftSection = {
      id: newId(),
      kind: heading === undefined ? kind : (before?.kind ?? 'other'),
      heading: heading ?? headingName(kind, language),
      namedByKind: heading === undefined,
      standardHeading: heading === undefined ? true : (before?.standardHeading ?? true),
      source: before?.source,
      body: '',
      ...fields,
    }
    sections.push(section)
    return section.id
  }

  if (text(content.summary)) {
    sectionIds.set('summary', addSection('summary', { body: text(content.summary) }))
  }

  for (const kind of ['experience', 'education', 'projects', 'certifications'] as const) {
    const items = entryLists[kind](content)
    if (items.length === 0) continue
    const entries: DraftEntry[] = items.map((item, index) => {
      const id = newId('entry')
      entryIds.set(`${kind}[${index}]`, id)
      return {
        id,
        title: text(item.title),
        organization: text(item.organization),
        location: text(item.location),
        start: text(item.start),
        end: text(item.end),
        bullets: item.bullets.map(text).filter(Boolean).join('\n'),
      }
    })
    sectionIds.set(kind, addSection(kind, { entries }))
  }

  if (content.skills.length > 0) {
    sectionIds.set('skills', addSection('skills', { body: skillsBody(content) }))
  }
  if (content.languages.length > 0) {
    const lines = content.languages.map((l) =>
      [text(l.language), text(l.level)].filter(Boolean).join(' – '),
    )
    sectionIds.set('languages', addSection('languages', { body: lines.join('\n') }))
  }
  // Skills go above the jobs when the resume had them there, as many technical ones do.
  const place = (kind: SectionKind) => previous.sections.findIndex((s) => s.kind === kind)
  if (place('skills') !== -1 && place('skills') < place('experience')) {
    const from = sections.findIndex((s) => s.kind === 'skills')
    const to = sections.findIndex((s) => s.kind === 'experience')
    if (from > to && to !== -1) sections.splice(to, 0, ...sections.splice(from, 1))
  }
  content.otherSections.forEach((other, index) => {
    const body = other.items.map((item) => `• ${text(item)}`).join('\n')
    const id = addSection('other', { body }, text(other.heading) || headingName('other', language))
    sectionIds.set(`otherSections[${index}]`, id)
  })

  const contact = content.contact
  const header = [
    content.name,
    content.headline,
    contact.email,
    contact.phone,
    contact.location,
    contact.linkedin,
    ...contact.websites,
  ]
    .map(text)
    .filter(Boolean)
    .join('\n')

  const entryFindings = extraction.findings.flatMap((finding): EntryFinding[] => {
    const match = /^(\w+)(\[\d+\])?(?:\.(\w+)\[(\d+)\])?/.exec(finding.path)
    if (!match) return []
    const [, list, index = '', field, bulletIndex] = match
    const sectionId = sectionIds.get(list + (list === 'otherSections' ? index : ''))
    if (!sectionId) return []
    const entryId = entryIds.get(`${list}${index}`)
    let bullet: string | undefined
    if (entryId && field && bulletIndex !== undefined && list in entryLists) {
      const kind = list as EntryKind
      const entryIndex = Number(index.slice(1, -1))
      if (field === bulletField[kind]) {
        bullet = text(entryLists[kind](content)[entryIndex]?.bullets[Number(bulletIndex)])
      }
    }
    return [
      {
        key: `${finding.ruleId}:${finding.path}`,
        ruleId: finding.ruleId,
        severity: finding.severity,
        title: finding.title,
        why: finding.why,
        fix: finding.fix,
        subject: finding.subject,
        sectionId,
        entryId,
        bullet: bullet || undefined,
      },
    ]
  })

  return {
    language,
    header: header || previous.header,
    sections,
    done: previous.done,
    entryFindings,
    leftOut: extraction.removed.length,
    ...(extraction.missing?.length ? { missing: extraction.missing } : {}),
    ...(text(content.headline) ? { headline: text(content.headline) } : {}),
    ...(previous.photo ? { photo: previous.photo } : {}),
    ...(previous.jobAd ? { jobAd: previous.jobAd } : {}),
  }
}
