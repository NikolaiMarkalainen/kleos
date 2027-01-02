import { linkHref } from '../../utils/linkHref'
import type { ResumeLanguage } from './language'

export type HeaderKind = 'name' | 'email' | 'phone' | 'link' | 'location'

export type HeaderProblem =
  | 'several_on_line'
  | 'name_not_first'
  | 'name_is_title'
  | 'name_case'
  | 'name_single'
  | 'email_invalid'
  | 'email_typo'
  | 'email_case'
  | 'phone_length'
  | 'phone_country'
  | 'phone_spacing'
  | 'link_invalid'
  | 'linkedin_profile'

export type HeaderIssue = {
  problem: HeaderProblem
  /** The text it is about; empty for the contact details as a whole. */
  text: string
  /** What to write instead, when that is certain enough to offer. */
  fix?: string
}

export type HeaderCheck = {
  /** What was recognized and is written properly. */
  fine: { kind: HeaderKind; text: string }[]
  issues: HeaderIssue[]
}

const SEPARATOR = /\s*[|•·]\s*/
const EMAIL = /^[\w.!#$%&'*+/=?^`{}~-]+@(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+\p{L}{2,}$/u
const DOCUMENT_TITLE = /^(?:cv|c\.v\.|curriculum vitae|r[eé]sum[eé]|ansioluettelo)$/i

/** Common slips in the best-known mail domains. */
const DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.fi': 'gmail.com',
  'gamil.com': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlook.con': 'outlook.com',
  'outlok.com': 'outlook.com',
}

const pieces = (header: string) =>
  header
    .split('\n')
    .flatMap((line) => line.split(SEPARATOR))
    .map((piece) => piece.trim())
    .filter(Boolean)

/** "Puh. +358 40 ..." and "Email: jane@..." without the label. */
const withoutLabel = (text: string) =>
  text.replace(/^(?:e-?mail|s(?:ähkö)?posti|phone|tel|mobile|puh(?:elin)?|gsm)\s*[.:]+\s*/i, '')

const digits = (text: string) => text.replace(/\D/g, '')

const isPhone = (text: string) => /^\+?[\d\s().\-/]+$/.test(text) && digits(text).length >= 5

const capitalized = (name: string) =>
  name.toLocaleLowerCase('fi').replace(/(^|[\s'’-])(\p{Ll})/gu, (_, before, letter) => before + letter.toLocaleUpperCase('fi'))

/** A Finnish mobile number the usual way, "+358 40 123 4567"; other numbers as they are. */
function spacedPhone(phone: string) {
  const match = /^\+358([45]\d)(\d{3})(\d{3,4})$/.exec(phone.replace(/[\s().\-/]/g, ''))
  return match ? `+358 ${match[1]} ${match[2]} ${match[3]}` : phone
}

function checkName(name: string): HeaderIssue | null {
  if (DOCUMENT_TITLE.test(name)) return { problem: 'name_is_title', text: name, fix: '' }
  if (/[\d@/]/.test(name) || linkHref(name)) return { problem: 'name_not_first', text: name }
  const letters = name.replace(/[^\p{L}]/gu, '')
  if (letters.length > 3 && (letters === letters.toLocaleUpperCase('fi') || letters === letters.toLocaleLowerCase('fi'))) {
    return { problem: 'name_case', text: name, fix: capitalized(name) }
  }
  return /\s/.test(name) ? null : { problem: 'name_single', text: name }
}

function checkEmail(text: string): HeaderIssue | null {
  const email = withoutLabel(text)
  if (!EMAIL.test(email) || email.includes('..')) return { problem: 'email_invalid', text }
  const [user, domain] = email.split('@')
  const meant = DOMAIN_TYPOS[domain.toLowerCase()]
  if (meant) return { problem: 'email_typo', text, fix: `${user}@${meant}` }
  return email === email.toLowerCase() ? null : { problem: 'email_case', text, fix: email.toLowerCase() }
}

function checkPhone(text: string, language: ResumeLanguage): HeaderIssue | null {
  // "+358 (0)40": the zero is only for calls inside the country.
  const phone = withoutLabel(text).replace(/^(\+|00)(\d{1,3})\s*\(0\)\s*/, '+$2 ').replace(/^00/, '+')
  const count = digits(phone).length
  if (count < 7 || count > 15) return { problem: 'phone_length', text }
  if (!phone.startsWith('+')) {
    const finnish = language === 'fi' && /^0[45]\d{7,8}$/.test(digits(phone))
    return {
      problem: 'phone_country',
      text,
      ...(finnish && { fix: spacedPhone(`+358${digits(phone).slice(1)}`) }),
    }
  }
  const spaced = spacedPhone(phone)
  return spaced === withoutLabel(text) ? null : { problem: 'phone_spacing', text, fix: spaced }
}

function checkLink(text: string): HeaderIssue | null {
  if (/\s/.test(text)) return { problem: 'link_invalid', text }
  const plain = text.replace(/^https?:\/\//i, '').replace(/^www\./i, '')
  if (/^linkedin\.com/i.test(plain)) {
    return /^linkedin\.com\/in\/[^/?#]+/i.test(plain) ? null : { problem: 'linkedin_profile', text }
  }
  if (/^github\.com\/?$/i.test(plain)) return { problem: 'link_invalid', text }
  return /^[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/u.test(plain)
    ? null
    : { problem: 'link_invalid', text }
}

function kindOf(text: string): HeaderKind | null {
  const plain = withoutLabel(text)
  if (plain.includes('@')) return 'email'
  if (isPhone(plain)) return 'phone'
  if (/^(?:https?:|www\.)|(?:linkedin|github|gitlab)\.com/i.test(plain) || linkHref(plain)) return 'link'
  // "Espoo, Suomi": a headline with a comma is longer or has other marks.
  if (/^[\p{L} .'-]{2,30},\s*[\p{L} .'-]{2,30}$/u.test(plain) && plain.split(/\s+/).length <= 4) return 'location'
  return null
}

/**
 * Checks how the name and contact details are written, without AI. A line it does not
 * recognize, such as the headline, is left alone.
 */
export function checkHeader(header: string, language: ResumeLanguage, headline?: string): HeaderCheck {
  const fine: HeaderCheck['fine'] = []
  const issues: HeaderIssue[] = []
  const all = pieces(header)
  if (header.split('\n').some((line) => SEPARATOR.test(line.trim()))) {
    issues.push({ problem: 'several_on_line', text: '', fix: all.join('\n') })
  }
  all.forEach((text, index) => {
    const kind = index === 0 ? 'name' : text === headline?.trim() ? null : kindOf(text)
    if (!kind) return
    const issue =
      kind === 'name'
        ? checkName(text)
        : kind === 'email'
          ? checkEmail(text)
          : kind === 'phone'
            ? checkPhone(text, language)
            : kind === 'link'
              ? checkLink(text)
              : null
    if (issue) issues.push(issue)
    else fine.push({ kind, text })
  })
  return { fine, issues }
}

/** The header with an issue's fix put in; an empty fix takes the line away. */
export function applyHeaderFix(header: string, issue: HeaderIssue) {
  if (issue.fix === undefined) return header
  if (issue.problem === 'several_on_line') return issue.fix
  const at = header.indexOf(issue.text)
  if (at === -1) return header
  const next = header.slice(0, at) + issue.fix + header.slice(at + issue.text.length)
  return issue.fix ? next : next.replace(/^\s+/, '')
}
