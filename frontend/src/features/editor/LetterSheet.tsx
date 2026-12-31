import type { Letter } from '../../types/letter'
import type { ResumeDraft } from './draft'
import type { ResumeLanguage } from './language'

type LetterSheetProps = {
  letter: Letter
  language: ResumeLanguage
  /** The resume version whose name and contact details head the letter. */
  resume: ResumeDraft
  date: Date
}

const dateLocale = { en: 'en-GB', fi: 'fi-FI' } as const

/** A cover letter as it prints, in the same style as the resume. Not shown on screen. */
export function LetterSheet({ letter, language, resume, date }: LetterSheetProps) {
  const [name, ...details] = resume.header
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const contact = details.filter((line) => line !== resume.headline?.trim())
  return (
    <article
      lang={language}
      className="hidden font-resume text-[11pt] leading-[1.45] text-black print:block"
    >
      {name && <p className="text-[22pt] leading-tight font-bold text-resume-accent">{name}</p>}
      <p className="mt-[3pt] text-[10pt] text-neutral-700">{contact.join('  |  ')}</p>
      <p className="mt-[24pt]">{date.toLocaleDateString(dateLocale[language], { dateStyle: 'long' })}</p>
      <h1 className="mt-[14pt] text-[12pt] font-bold">{letter.subject}</h1>
      {letter.body
        .split(/\n\s*\n/)
        .filter((paragraph) => paragraph.trim())
        .map((paragraph, index) => (
          <p key={index} className="mt-[10pt] break-inside-avoid whitespace-pre-line">
            {paragraph.trim()}
          </p>
        ))}
      <p>{name}</p>
    </article>
  )
}
