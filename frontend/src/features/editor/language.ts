import i18n from '../../i18n'
import type { CvSections, SectionKind } from '../../types/cv'

/** Languages a resume can be written in; they set the standard section headings. */
export const resumeLanguages = ['en', 'fi'] as const
export type ResumeLanguage = (typeof resumeLanguages)[number]

/** The standard heading for `kind` in a resume written in `language`. */
export function headingName(kind: SectionKind, language: ResumeLanguage) {
  return i18n.getFixedT(language, 'resume')(`sections.${kind}`)
}

/** Every standard heading in `language`, by section kind. */
export function headingNames(language: ResumeLanguage) {
  const kinds = Object.keys(i18n.getResourceBundle('en', 'resume').sections) as SectionKind[]
  return Object.fromEntries(kinds.map((kind) => [kind, headingName(kind, language)])) as Record<
    SectionKind,
    string
  >
}

/**
 * The language the uploaded resume is written in, as the backend recognized it from its
 * headings (it knows many more of them than the standard names here). The user can change it.
 */
export function detectLanguage(cv: CvSections): ResumeLanguage {
  return (resumeLanguages as readonly string[]).includes(cv.language) ? cv.language : 'en'
}

/**
 * How to name a heading choice in the editor: the heading as it will appear on the resume,
 * plus its meaning in the app's language when the resume is in another one.
 */
export function headingOptionLabel(kind: SectionKind, language: ResumeLanguage) {
  const name = headingName(kind, language)
  const appName = headingName(kind, 'en')
  return name === appName ? name : `${name} (${appName})`
}
