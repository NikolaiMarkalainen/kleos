import type { DraftAnswer, TailorReview } from './review'
import type {
  ContactField,
  Severity,
  CvSections,
  SectionBlock,
  SectionKind,
  SectionSuggestion,
} from '../../types/cv'
import type { SkillIdea } from '../../types/trends'
import { suggestionKey } from '../upload/findings'
import type { ResumeLanguage } from './language'
import type { DraftLetters, TranslationInfo } from './versions'

/**
 * The editable resume: plain text per section, in the user's own words.
 * Built from the backend's `CvSections`; this is the only place that knows that shape,
 * so a richer backend model (entries, line ids) only changes {@link draftFromSections}.
 */
export type DraftSection = {
  id: string
  kind: SectionKind
  heading: string
  /**
   * The heading is the standard name for `kind` in the resume's language, so it changes
   * with the language. False for the PDF's own wording, which stays as written.
   */
  namedByKind: boolean
  /** Whether ATS software commonly recognizes the heading. */
  standardHeading: boolean
  /** The heading as it was in the uploaded PDF; undefined for sections added here. */
  source?: { heading: string; kind: SectionKind; standardHeading: boolean }
  /** Lines of text; a blank line separates blocks (entries, paragraphs). */
  body: string
  /** Set once the AI organized the resume: the section is a list of entries instead of `body`. */
  entries?: DraftEntry[]
}

/** One job, school, project or certificate, as fields. */
export type DraftEntry = {
  id: string
  /** Job title, qualification, project or certificate name. */
  title: string
  /** Employer, school, project link or issuer. */
  organization: string
  location: string
  start: string
  end: string
  /** Highlights or details, one per line. */
  bullets: string
}

/** A finding about one entry (from the AI step), tied to it so edits can resolve it. */
export type EntryFinding = {
  key: string
  ruleId: string
  severity: Severity
  title: string
  why: string
  fix: string
  /** What it is about, e.g. the job title. */
  subject: string | null
  sectionId: string
  entryId?: string
  /** For a finding about one bullet: its text when the finding was made. */
  bullet?: string
}

export type ResumeDraft = {
  /** The language the resume is written in: it sets the standard headings. */
  language: ResumeLanguage
  /** Name and contact details, one per line; the first line is the name. */
  header: string
  sections: DraftSection[]
  /** Optional photo as a small JPEG data URL. Off unless the user adds one. */
  photo?: string
  /** Keys of findings the user marked as done (ones the app cannot check itself). */
  done: string[]
  /** The header line that is the headline ("Backend engineer"), once the AI organized it. */
  headline?: string
  /** The pasted job ad, if any (kept in this tab only). */
  jobAd?: string
  /** The latest proposed rewrites and job match, for review. */
  review?: TailorReview
  /** The user's answers to the AI's questions, kept for the next check. */
  answers?: DraftAnswer[]
  /** Skills in demand from the latest web search. */
  trends?: SkillIdea[]
  /** Findings about single entries, once the AI organized the resume. */
  entryFindings?: EntryFinding[]
  /** How many things the AI returned that are not in the resume (left out, never shown). */
  leftOut?: number
  /** Lines of the resume that the AI put in none of the fields, for the user to check. */
  missing?: string[]
  /** The same resume in the other language, once the user made one. */
  otherVersion?: ResumeDraft
  /** Set when this version was translated from the other one. */
  translation?: TranslationInfo
  /** Why the user wants the job, in their own words, for the cover letters. */
  motivation?: string
  letters?: DraftLetters
  /** What the user wants the profile to say, in their own words. */
  profileNotes?: string
  /** The draft as it was before the AI organized it, for undo. */
  beforeOrganize?: ResumeDraft
}

/** Section kinds a user can add or rename to, in the usual resume order. */
export const standardKinds = [
  'summary',
  'experience',
  'education',
  'skills',
  'projects',
  'certifications',
  'languages',
  'awards',
  'volunteering',
  'interests',
  'references',
] as const satisfies readonly SectionKind[]

/** Kinds made of entries: several jobs, schools, projects or certificates. */
export const entryKinds: ReadonlySet<SectionKind> = new Set([
  'experience',
  'education',
  'projects',
  'certifications',
])

export type StandardKind = (typeof standardKinds)[number]

let fallbackId = 0
/** Unique even across a saved draft and a reload, so restored and new items never clash. */
export function newId(prefix = 'section') {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `${prefix}-${crypto.randomUUID()}`
  fallbackId += 1
  return `${prefix}-${Date.now()}-${fallbackId}`
}

function blocksToText(blocks: readonly SectionBlock[]) {
  return blocks.map((block) => block.lines.map((line) => line.text).join('\n')).join('\n\n')
}

export function draftFromSections(cv: CvSections, language: ResumeLanguage): ResumeDraft {
  return {
    language,
    done: [],
    header: blocksToText(cv.header),
    sections: cv.sections.map((section) => ({
      id: newId(),
      kind: section.kind,
      heading: section.heading.text,
      namedByKind: false,
      standardHeading: section.standardHeading,
      source: {
        heading: section.heading.text,
        kind: section.kind,
        standardHeading: section.standardHeading,
      },
      body: blocksToText(section.blocks),
    })),
  }
}

export type DraftAction =
  | { type: 'header'; text: string }
  | { type: 'profileNotes'; text: string }
  /** Marks a finding as done, or not, by its `suggestionKey`. */
  | { type: 'done'; key: string; done: boolean }
  /**
   * Writes the resume in another language: standard headings switch to `names`, including
   * the PDF's headings that were standard ones. Unusual headings and all text stay as written.
   */
  | { type: 'language'; language: ResumeLanguage; names: Record<SectionKind, string> }
  /** Sets the photo, or removes it with `null`. */
  | { type: 'photo'; dataUrl: string | null }
  | { type: 'add'; kind: StandardKind; heading: string }
  /** Keeps the skills in demand that a web search gave. */
  | { type: 'trends'; ideas: SkillIdea[] }
  /** Adds a skill the user says they have, to the skills section (made if needed). */
  | { type: 'addSkill'; skill: string; heading: string }
  | { type: 'remove'; id: string }
  /** Puts a removed section back at `index` (for undo). */
  | { type: 'insert'; section: DraftSection; index: number }
  | { type: 'move'; id: string; by: -1 | 1 }
  | { type: 'body'; id: string; text: string }
  | { type: 'heading'; id: string; kind: StandardKind; heading: string }
  /** Back to the heading the section had in the PDF. */
  | { type: 'restoreHeading'; id: string }
  /** Replaces the whole draft (the AI's organized version), keeping the old one for undo. */
  | { type: 'organize'; draft: ResumeDraft }
  /** Back to the draft from before organizing; the photo stays as it is now. */
  | { type: 'undoOrganize' }
  | { type: 'entry'; sectionId: string; entryId: string; field: EntryField; value: string }
  | { type: 'addEntry'; sectionId: string }
  /** Turns a section's text into entries, as `splitEntries` read them. */
  | { type: 'useEntries'; id: string; entries: DraftEntry[] }
  /** Adds a project, or puts it in place of the text of the entry `replace`. */
  | { type: 'addProject'; sectionId: string; project: ProjectText; replace?: string }
  | { type: 'removeEntry'; sectionId: string; entryId: string }
  | { type: 'moveEntry'; sectionId: string; entryId: string; by: -1 | 1 }

export type ProjectText = Pick<DraftEntry, 'title' | 'organization' | 'bullets'>

export type EntryField = Exclude<keyof DraftEntry, 'id'>

export function emptyEntry(): DraftEntry {
  return { id: newId('entry'), title: '', organization: '', location: '', start: '', end: '', bullets: '' }
}

function moveItem<T extends { id: string }>(items: readonly T[], id: string, by: -1 | 1) {
  const from = items.findIndex((item) => item.id === id)
  const to = from + by
  if (from === -1 || to < 0 || to >= items.length) return null
  const moved = [...items]
  const [item] = moved.splice(from, 1)
  moved.splice(to, 0, item)
  return moved
}

/**
 * Whether the resume is sorted into fields, by the AI or by hand: there are entries, and no
 * jobs, schools, projects or certificates left as plain text.
 */
export function isSorted(draft: ResumeDraft) {
  if (draft.beforeOrganize) return true
  return (
    draft.sections.some((s) => s.entries) &&
    !draft.sections.some((s) => entryKinds.has(s.kind) && !s.entries && s.body.trim())
  )
}

/** Where a new section of `kind` goes: after the last section that usually comes before it. */
export function insertIndex(sections: readonly DraftSection[], kind: StandardKind) {
  const rank = (k: SectionKind) => {
    const index = (standardKinds as readonly SectionKind[]).indexOf(k)
    return index === -1 ? standardKinds.length : index
  }
  let index = 0
  sections.forEach((section, i) => {
    if (rank(section.kind) <= rank(kind)) index = i + 1
  })
  return index
}

function updateSection(
  draft: ResumeDraft,
  id: string,
  change: (section: DraftSection) => DraftSection,
): ResumeDraft {
  return {
    ...draft,
    sections: draft.sections.map((section) => (section.id === id ? change(section) : section)),
  }
}

function updateEntries(
  draft: ResumeDraft,
  sectionId: string,
  change: (entries: DraftEntry[]) => DraftEntry[],
): ResumeDraft {
  return updateSection(draft, sectionId, (s) => (s.entries ? { ...s, entries: change(s.entries) } : s))
}

export function draftReducer(draft: ResumeDraft, action: DraftAction): ResumeDraft {
  switch (action.type) {
    case 'header':
      return { ...draft, header: action.text }
    case 'profileNotes':
      return { ...draft, profileNotes: action.text }
    case 'done': {
      const others = draft.done.filter((key) => key !== action.key)
      return { ...draft, done: action.done ? [...others, action.key] : others }
    }
    case 'language':
      return {
        ...draft,
        language: action.language,
        sections: draft.sections.map((s) =>
          s.namedByKind || (s.standardHeading && s.kind !== 'other')
            ? { ...s, heading: action.names[s.kind], namedByKind: true, standardHeading: true }
            : s,
        ),
      }
    case 'photo': {
      if (action.dataUrl) return { ...draft, photo: action.dataUrl }
      const { photo: _removed, ...rest } = draft
      return rest
    }
    case 'add': {
      const sections = [...draft.sections]
      sections.splice(insertIndex(sections, action.kind), 0, {
        id: newId(),
        kind: action.kind,
        heading: action.heading,
        namedByKind: true,
        standardHeading: true,
        body: '',
        ...(entryKinds.has(action.kind) && { entries: [emptyEntry()] }),
      })
      return { ...draft, sections }
    }
    case 'trends':
      return { ...draft, trends: action.ideas }
    case 'addSkill': {
      const isSkills = (s: DraftSection) => s.kind === 'skills' && !s.entries
      const base = draft.sections.some(isSkills)
        ? draft
        : draftReducer(draft, { type: 'add', kind: 'skills', heading: action.heading })
      const section = base.sections.find(isSkills)
      if (!section) return draft
      return updateSection(base, section.id, (s) => {
        const body = s.body.trimEnd()
        // Grouped skills ("Frontend: ...") get a line of their own for it.
        const last = body.split('\n').at(-1) ?? ''
        const separator = !body ? '' : /^[^,()]{1,40}:(?:\s|$)/.test(last) ? '\n' : ', '
        return { ...s, body: body + separator + action.skill }
      })
    }
    case 'remove':
      return { ...draft, sections: draft.sections.filter((s) => s.id !== action.id) }
    case 'insert': {
      const sections = [...draft.sections]
      sections.splice(Math.min(action.index, sections.length), 0, action.section)
      return { ...draft, sections }
    }
    case 'move': {
      const sections = moveItem(draft.sections, action.id, action.by)
      return sections ? { ...draft, sections } : draft
    }
    case 'organize': {
      const { beforeOrganize: _older, ...previous } = draft
      return { ...action.draft, beforeOrganize: previous }
    }
    case 'undoOrganize': {
      if (!draft.beforeOrganize) return draft
      const { photo: _old, ...restored } = draft.beforeOrganize
      return draft.photo ? { ...restored, photo: draft.photo } : restored
    }
    case 'entry':
      return updateEntries(draft, action.sectionId, (entries) =>
        entries.map((e) => (e.id === action.entryId ? { ...e, [action.field]: action.value } : e)),
      )
    case 'addEntry':
      return updateEntries(draft, action.sectionId, (entries) => [...entries, emptyEntry()])
    case 'useEntries':
      return updateSection(draft, action.id, (s) => ({ ...s, body: '', entries: action.entries }))
    case 'addProject': {
      const { project, replace } = action
      return updateSection(draft, action.sectionId, (s) => {
        if (!s.entries) {
          const bullets = project.bullets.split('\n').filter((line) => line.trim())
          const text = [project.title, project.organization, ...bullets.map((line) => `• ${line}`)]
          return { ...s, body: [s.body.trimEnd(), text.join('\n')].filter(Boolean).join('\n\n') }
        }
        if (replace) {
          return { ...s, entries: s.entries.map((e) => (e.id === replace ? { ...e, ...project } : e)) }
        }
        // An entry that is still empty was only waiting to be filled in.
        const filled = s.entries.filter((e) => Object.entries(e).some(([k, v]) => k !== 'id' && v.trim()))
        return { ...s, entries: [...filled, { ...emptyEntry(), ...project }] }
      })
    }
    case 'removeEntry':
      return updateEntries(draft, action.sectionId, (entries) =>
        entries.filter((e) => e.id !== action.entryId),
      )
    case 'moveEntry':
      return updateEntries(
        draft,
        action.sectionId,
        (entries) => moveItem(entries, action.entryId, action.by) ?? entries,
      )
    case 'body':
      return updateSection(draft, action.id, (s) => ({ ...s, body: action.text }))
    case 'heading':
      return updateSection(draft, action.id, (s) => ({
        ...s,
        kind: action.kind,
        heading: action.heading,
        namedByKind: true,
        standardHeading: true,
      }))
    case 'restoreHeading':
      return updateSection(draft, action.id, (s) =>
        s.source ? { ...s, ...s.source, namedByKind: false } : s,
      )
  }
}

/** Web addresses in `text`: with a scheme, `www.`, or a bare domain; e-mail addresses excluded. */
function webAddresses(text: string) {
  const pattern = /(?<![@\w.-])(?:https?:\/\/|www\.)?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?(?![\w@-])/gi
  return text.match(pattern) ?? []
}

/**
 * How to spot a contact detail in the header text. Location has no check: place names
 * cannot be told apart from other words, so the user marks it done instead.
 */
const contactChecks: Partial<Record<ContactField, (header: string) => boolean>> = {
  email: (header) => /[^\s@]+@[^\s@]+\.[^\s@]+/.test(header),
  phone: (header) => /\+?\d[\d\s().-]{6,}\d/.test(header),
  linkedin: (header) => /linkedin\.com\/\S+/i.test(header),
  website: (header) => webAddresses(header).some((url) => !/linkedin\.com/i.test(url)),
}

/** Whether `suggestion` has its own check; the others need the user to mark them done. */
export function canCheck(suggestion: SectionSuggestion) {
  return suggestion.type !== 'add_contact_field' || suggestion.field in contactChecks
}

/** Every line of the resume's text, trimmed, entry fields included. */
function allLines(draft: ResumeDraft) {
  const entryTexts = (s: DraftSection) =>
    (s.entries ?? []).flatMap((e) => [e.title, e.organization, e.location, e.start, e.end, e.bullets])
  return [draft.header, ...draft.sections.flatMap((s) => [s.body, ...entryTexts(s)])]
    .flatMap((text) => text.split('\n'))
    .map((line) => line.trim())
}

/**
 * Whether the draft has dealt with a finding: the section or contact detail is there, the
 * unusual heading was renamed to a standard one (or its section removed), the unwanted line
 * is gone, or the user marked it done.
 */
export function isSuggestionResolved(draft: ResumeDraft, suggestion: SectionSuggestion) {
  if (draft.done.includes(suggestionKey(suggestion))) return true
  switch (suggestion.type) {
    case 'add_section':
      return draft.sections.some((s) => s.kind === suggestion.kind)
    case 'add_contact_field': {
      const check = contactChecks[suggestion.field]
      // Details in a references section belong to someone else, so only the header counts.
      return check !== undefined && check(draft.header)
    }
    case 'rename_heading':
      return !draft.sections.some((s) => s.source?.heading === suggestion.heading && !s.namedByKind)
    case 'remove_content': {
      const unwanted = suggestion.text.trim()
      return !allLines(draft).some((line) => line.includes(unwanted))
    }
  }
}

/** A block of the preview: bullet lines become a list, other lines stay as lines. */
export type PreviewBlock = { type: 'lines'; lines: string[] } | { type: 'list'; items: string[] }

const BULLET = /^\s*[•\-–—*▪●◦·]\s+/

/** Splits section text into blocks for the preview; a blank line always starts a new block. */
export function previewBlocks(text: string): PreviewBlock[] {
  const blocks: PreviewBlock[] = []
  for (const chunk of text.split(/\n\s*\n/)) {
    let current: PreviewBlock | undefined
    for (const raw of chunk.split('\n')) {
      const line = raw.trim()
      if (!line) continue
      if (BULLET.test(line)) {
        const item = line.replace(BULLET, '')
        if (current?.type === 'list') current.items.push(item)
        else blocks.push((current = { type: 'list', items: [item] }))
      } else if (current?.type === 'lines') {
        current.lines.push(line)
      } else {
        blocks.push((current = { type: 'lines', lines: [line] }))
      }
    }
  }
  return blocks
}

/** The entry a finding is about, if it still exists. */
export function findingEntry(draft: ResumeDraft, finding: EntryFinding) {
  const section = draft.sections.find((s) => s.id === finding.sectionId)
  return section?.entries?.find((e) => e.id === finding.entryId)
}

const bulletLines = (text: string) => text.split('\n').map((line) => line.trim())

/**
 * Whether the draft has dealt with an entry finding: the dates, title or highlights are
 * there now, the flagged bullet was rewritten, the entry was removed, or the user marked it
 * done (for rules the app has no check for).
 */
export function isEntryFindingResolved(draft: ResumeDraft, finding: EntryFinding) {
  if (draft.done.includes(finding.key)) return true
  if (!finding.entryId) return false
  const entry = findingEntry(draft, finding)
  if (!entry) return true
  switch (finding.ruleId) {
    case 'content.experience_missing_dates':
    case 'content.education_missing_dates':
      return entry.start.trim() !== '' || entry.end.trim() !== ''
    case 'content.experience_missing_title':
      return entry.title.trim() !== ''
    case 'content.experience_no_highlights':
      return entry.bullets.trim() !== ''
    default:
      return finding.bullet !== undefined && !bulletLines(entry.bullets).includes(finding.bullet.trim())
  }
}

/** Entry rules the app checks itself; others are checked by their bullet, or marked done. */
const checkedEntryRules = new Set([
  'content.experience_missing_dates',
  'content.education_missing_dates',
  'content.experience_missing_title',
  'content.experience_no_highlights',
])

/** Whether the app can tell by itself when an entry finding is fixed. */
export function canCheckEntryFinding(finding: EntryFinding) {
  return (
    finding.entryId !== undefined &&
    (checkedEntryRules.has(finding.ruleId) || finding.bullet !== undefined)
  )
}
