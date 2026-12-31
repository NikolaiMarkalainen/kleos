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

/** Words that are common in resumes of one language and not used in the other. */
const typicalWords: Record<ResumeLanguage, ReadonlySet<string>> = {
  en: new Set(
    'and the of with for to in from by at as experience education skills summary languages projects references present'.split(
      ' ',
    ),
  ),
  fi: new Set(
    'ja sekä tai on oli joka jossa olen kanssa että mm koulutus kokemus työkokemus osaaminen profiili kielitaito projektit suosittelijat nykyhetki tehtävät suomi englanti'.split(
      ' ',
    ),
  ),
}

/**
 * The language the uploaded resume is written in, told by its typical words. English when
 * unclear. (`cv.language` is the language of the feedback, not of the resume.) The user can
 * change it.
 */
export function detectLanguage(cv: CvSections): ResumeLanguage {
  const lines = [
    ...cv.header.flatMap((block) => block.lines),
    ...cv.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap((block) => block.lines)]),
  ]
  const words = lines.flatMap((line) => line.text.toLowerCase().match(/\p{L}+/gu) ?? [])
  const count = (language: ResumeLanguage) =>
    words.filter((word) => typicalWords[language].has(word)).length
  return count('fi') > count('en') ? 'fi' : 'en'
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
