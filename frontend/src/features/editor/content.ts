import type { CvContent } from '../../types/extract'
import { entryFieldId, HEADER_FIELD_ID, textFieldId } from './fields'
import type { DraftEntry, DraftSection, ResumeDraft } from './draft'

/** Where a path of the sent `content` lives in the draft, so a proposal can be applied there. */
export type ContentTarget =
  | { type: 'headline' }
  | { type: 'summary' }
  | { type: 'bullet'; sectionId: string; entryId: string }
  | { type: 'section'; sectionId: string }

/** Lines of an entry's highlights, without bullet marks; one highlight per line. */
export function bulletLines(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim().replace(/^[•\-–—*▪●◦·]\s+/, ''))
    .filter(Boolean)
}

const lines = (text: string) => bulletLines(text)
const joined = (text: string) => lines(text).join(' ')

function entriesOf(sections: DraftSection[], kind: DraftSection['kind']) {
  return sections
    .filter((s) => s.kind === kind && s.entries)
    .flatMap((s) => (s.entries ?? []).map((entry) => ({ section: s, entry })))
}

/** A line of skills, with its label if it has one: "Cloud: AWS (EC2, S3), Docker". */
export function skillLine(line: string): { label: string | null; skills: string[] } {
  const plain = line.trim().replace(/^[•\-–—*▪●◦·]\s+/, '')
  const label = /^([^:,()]{1,40}):\s+(?=\S)/.exec(plain)
  return {
    label: label ? label[1].trim() : null,
    // A comma inside brackets belongs to the skill.
    skills: plain
      .slice(label ? label[0].length : 0)
      .split(/,(?![^()]*\))/)
      .map((skill) => skill.trim())
      .filter(Boolean),
  }
}

/** The missing lines that are still nowhere in the draft. */
export function stillMissing(draft: ResumeDraft) {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const now = plain(draftText(draft))
  return (draft.missing ?? []).filter((line) => !now.includes(plain(line)))
}

const orNull = (text: string) => text.trim() || null

/**
 * The draft as the backend's `content`, for `POST /api/cv/improve`, with where each path
 * lives in the draft. Contact details and the name are left out on purpose: the AI does not
 * need them to suggest wording, so they are not sent.
 */
export function contentFromDraft(draft: ResumeDraft): {
  content: CvContent
  targets: Map<string, ContentTarget>
} {
  const targets = new Map<string, ContentTarget>()
  const headerLines = draft.header.split('\n').map((line) => line.trim())
  const headline =
    draft.headline && headerLines.includes(draft.headline.trim()) ? draft.headline.trim() : null
  targets.set('headline', { type: 'headline' })

  const summary = draft.sections.find((s) => s.kind === 'summary' && !s.entries)
  targets.set('summary', { type: 'summary' })

  function entryList<T>(
    kind: DraftSection['kind'],
    path: string,
    bulletField: string | null,
    make: (entry: DraftEntry, bullets: string[]) => T,
  ): T[] {
    return entriesOf(draft.sections, kind).map(({ section, entry }, index) => {
      const bullets = lines(entry.bullets)
      if (bulletField) {
        targets.set(`${path}[${index}]`, { type: 'bullet', sectionId: section.id, entryId: entry.id })
        bullets.forEach((_, i) =>
          targets.set(`${path}[${index}].${bulletField}[${i}]`, {
            type: 'bullet',
            sectionId: section.id,
            entryId: entry.id,
          }),
        )
      }
      return make(entry, bullets)
    })
  }

  const textSection = (kind: DraftSection['kind'], path: string) => {
    const section = draft.sections.find((s) => s.kind === kind && !s.entries)
    if (section) targets.set(path, { type: 'section', sectionId: section.id })
    return section
  }
  const skills = textSection('skills', 'skills')
  const languages = textSection('languages', 'languages')
  const others = draft.sections.filter(
    (s) => !s.entries && !['summary', 'skills', 'languages', 'contact'].includes(s.kind),
  )
  others.forEach((s, i) => targets.set(`otherSections[${i}]`, { type: 'section', sectionId: s.id }))

  const content: CvContent = {
    name: null,
    headline,
    contact: { email: null, phone: null, location: null, linkedin: null, websites: [] },
    summary: summary ? orNull(joined(summary.body)) : null,
    experience: entryList('experience', 'experience', 'highlights', (e, bullets) => ({
      title: orNull(e.title),
      employer: orNull(e.organization),
      location: orNull(e.location),
      start: orNull(e.start),
      end: orNull(e.end),
      highlights: bullets,
    })),
    education: entryList('education', 'education', 'details', (e, bullets) => ({
      qualification: orNull(e.title),
      institution: orNull(e.organization),
      location: orNull(e.location),
      start: orNull(e.start),
      end: orNull(e.end),
      details: bullets,
    })),
    skills: skills
      ? skills.body
          .split('\n')
          .flatMap((line) => skillLine(line).skills)
      : [],
    languages: languages
      ? lines(languages.body).map((line) => {
          const [language, ...level] = line.split(/\s+[–-]\s+|:\s*/)
          return { language: orNull(language), level: orNull(level.join(' ')) }
        })
      : [],
    certifications: entryList('certifications', 'certifications', null, (e) => ({
      name: orNull(e.title),
      issuer: orNull(e.organization),
      date: orNull(e.end || e.start),
    })),
    projects: entryList('projects', 'projects', 'highlights', (e, bullets) => ({
      name: orNull(e.title),
      link: orNull(e.organization),
      highlights: bullets,
    })),
    otherSections: others.map((s) => ({ heading: orNull(s.heading), items: lines(s.body) })),
  }
  return { content, targets }
}

/** Whether the draft has anything the AI can improve: a summary, jobs or projects. */
export function canImprove(draft: ResumeDraft) {
  return draft.sections.some(
    (s) => (s.entries?.length ?? 0) > 0 || (s.kind === 'summary' && s.body.trim() !== ''),
  )
}

/** All the resume's text, for checking whether a keyword is in it now. */
export function draftText(draft: ResumeDraft) {
  return [
    draft.header,
    ...draft.sections.flatMap((s) => [
      s.heading,
      s.body,
      ...(s.entries ?? []).flatMap((e) => [e.title, e.organization, e.location, e.bullets]),
    ]),
  ].join('\n')
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Whether `term` is in the resume now, as a whole word, ignoring case. */
export function hasTerm(text: string, term: string) {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term.trim())}(?![\\p{L}\\p{N}])`, 'iu')
  return pattern.test(text)
}

/** The DOM id of the field a target lives in, if it is on the page. */
export function targetFieldId(draft: ResumeDraft, target: ContentTarget) {
  switch (target.type) {
    case 'headline':
      return HEADER_FIELD_ID
    case 'summary': {
      const summary = draft.sections.find((s) => s.kind === 'summary' && !s.entries)
      return summary ? textFieldId(summary.id) : undefined
    }
    case 'bullet':
      return entryFieldId(target.entryId, 'bullets')
    case 'section':
      return textFieldId(target.sectionId)
  }
}
