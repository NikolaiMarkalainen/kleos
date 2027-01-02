import type { Letter } from '../../types/letter'
import type { TextItem, TranslatedItem } from '../../types/translate'
import { draftText } from './content'
import { draftReducer, type DraftSection, type ResumeDraft } from './draft'
import { headingNames, type ResumeLanguage } from './language'

/** A line of a translated version that the user should look at. */
export type TranslationNote = {
  /** The line as it is in the version; the note is settled once it changes. */
  line: string
  /** The line could not be translated safely and is still in the original language. */
  kept: boolean
  terms: string[]
}

/** How a translated version was made. */
export type TranslationInfo = {
  /** The text it was translated from, to tell when that has changed since. */
  sourceText: string
  notes: TranslationNote[]
}

/** The cover letters, and the job ad they were written for. */
export type DraftLetters = { jobAd: string } & Record<ResumeLanguage, Letter>

export type VersionAction =
  /** Adds (or replaces) the version in the other language and switches to it. */
  | { type: 'addVersion'; version: ResumeDraft }
  | { type: 'switchVersion' }
  | { type: 'motivation'; text: string }
  | { type: 'letters'; letters: DraftLetters }
  | { type: 'letter'; language: ResumeLanguage; field: 'subject' | 'body'; text: string }

export const otherLanguage = (language: ResumeLanguage): ResumeLanguage =>
  language === 'fi' ? 'en' : 'fi'

/** What belongs to the whole application, not to one language version. */
const sharedKeys = ['photo', 'jobAd', 'motivation', 'letters', 'trends', 'profileNotes'] as const

function split(draft: ResumeDraft) {
  const { otherVersion: _other, ...version } = draft
  const shared: Partial<ResumeDraft> = {}
  for (const key of sharedKeys) {
    if (version[key] !== undefined) Object.assign(shared, { [key]: version[key] })
    delete version[key]
  }
  return { version, shared }
}

/** `next` as the version being edited, with `draft` kept as the other one. */
function switchTo(draft: ResumeDraft, next: ResumeDraft): ResumeDraft {
  const { version, shared } = split(draft)
  return { ...split(next).version, ...shared, otherVersion: version }
}

/** Keeps the other version and the letters when organizing (or its undo) replaces the draft. */
export function keepApplication(before: ResumeDraft, after: ResumeDraft): ResumeDraft {
  const { otherVersion, jobAd, motivation, letters, profileNotes } = before
  return {
    ...after,
    ...(otherVersion && { otherVersion }),
    ...(jobAd && { jobAd }),
    ...(motivation && { motivation }),
    ...(letters && { letters }),
    ...(profileNotes && { profileNotes }),
  }
}

export function versionReducer(draft: ResumeDraft, action: VersionAction): ResumeDraft {
  switch (action.type) {
    case 'addVersion':
      return switchTo(draft, action.version)
    case 'switchVersion':
      return draft.otherVersion ? switchTo(draft, draft.otherVersion) : draft
    case 'motivation':
      return { ...draft, motivation: action.text }
    case 'letters':
      return { ...draft, letters: action.letters }
    case 'letter': {
      if (!draft.letters) return draft
      const letter = { ...draft.letters[action.language], [action.field]: action.text }
      return { ...draft, letters: { ...draft.letters, [action.language]: letter } }
    }
  }
}

const BULLET = /^\s*[•\-–—*▪●◦·]\s+/

/** Applies `change` to every non-empty line, leaving indents and bullet marks alone. */
function mapLines(text: string, path: string, change: (path: string, line: string) => string) {
  return text
    .split('\n')
    .map((raw, index) => {
      if (!raw.trim()) return raw
      const mark = BULLET.exec(raw)?.[0] ?? ''
      return mark + change(`${path}.${index}`, raw.slice(mark.length).trim())
    })
    .join('\n')
}

/**
 * Whether a header line may be sent for translating: a headline or a place, but not the
 * name (the first line), an address with numbers, a phone number, e-mail or link.
 */
const translatableHeader = (line: string, index: number) =>
  index > 0 && !/[\d@]|https?:|www\.|\w\.\w{2,}/i.test(line)

/** Standard headings get their fixed name in the other language instead of a translation. */
const hasStandardName = (s: DraftSection) =>
  s.namedByKind || (s.standardHeading && s.kind !== 'other')

/** Applies `change` to every text of the resume that differs between languages. */
function mapTexts(draft: ResumeDraft, change: (path: string, line: string) => string): ResumeDraft {
  let headline = draft.headline
  const header = draft.header
    .split('\n')
    .map((raw, index) => {
      const line = raw.trim()
      if (!line || !translatableHeader(line, index)) return raw
      const text = change(`header.${index}`, line)
      if (line === draft.headline?.trim()) headline = text
      return text
    })
    .join('\n')
  const sections = draft.sections.map((s, i) => {
    const at = `sections[${i}]`
    return {
      ...s,
      heading: hasStandardName(s) || !s.heading.trim() ? s.heading : change(`${at}.heading`, s.heading),
      body: mapLines(s.body, `${at}.body`, change),
      ...(s.entries && {
        entries: s.entries.map((entry, e) => {
          const field = (name: 'title' | 'organization' | 'location' | 'start' | 'end' | 'bullets') =>
            mapLines(entry[name], `${at}.entries[${e}].${name}`, change)
          return {
            id: entry.id,
            title: field('title'),
            organization: field('organization'),
            location: field('location'),
            start: field('start'),
            end: field('end'),
            bullets: field('bullets'),
          }
        }),
      }),
    }
  })
  return { ...draft, header, sections, ...(headline !== undefined && { headline }) }
}

/** Every line to translate. The name, e-mail address, phone number and links are left out. */
export function textsToTranslate(draft: ResumeDraft): TextItem[] {
  const items: TextItem[] = []
  mapTexts(draft, (path, text) => {
    // A bare date or number is the same in both languages.
    if (/\p{L}/u.test(text)) items.push({ path, text })
    return text
  })
  return items
}

/**
 * The version of `draft` in the other language, from its translated lines. Ids stay the
 * same; findings and suggested rewrites are about the original's wording and stay with it.
 */
export function translatedVersion(draft: ResumeDraft, items: readonly TranslatedItem[]): ResumeDraft {
  const language = otherLanguage(draft.language)
  const byPath = new Map(items.map((item) => [item.path, item]))
  const {
    review: _review,
    entryFindings: _findings,
    missing: _missing,
    leftOut: _leftOut,
    beforeOrganize: _before,
    otherVersion: _other,
    ...rest
  } = mapTexts(draft, (path, line) => byPath.get(path)?.text.trim() || line)
  return {
    ...draftReducer(rest, { type: 'language', language, names: headingNames(language) }),
    translation: {
      sourceText: draftText(draft),
      notes: items
        .filter((item) => item.kept || item.toCheck.length > 0)
        .map((item) => ({ line: item.text.trim(), kept: item.kept, terms: item.toCheck })),
    },
  }
}

/** The notes about lines that are still in the version as the translation left them. */
export function openNotes(draft: ResumeDraft) {
  const text = [
    draftText(draft),
    ...draft.sections.flatMap((s) => (s.entries ?? []).flatMap((e) => [e.start, e.end])),
  ].join('\n')
  return (draft.translation?.notes ?? []).filter((note) => text.includes(note.line))
}

/** Whether the version in the other language was made from an earlier text of this one. */
export function isOtherVersionStale(draft: ResumeDraft) {
  const source = draft.otherVersion?.translation?.sourceText
  return source !== undefined && source !== draftText(draft)
}
