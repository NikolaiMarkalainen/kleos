import type { DraftSection } from './draft'

export type GithubLink = { user: string; repo?: string }

const USER = '[a-z\\d](?:[a-z\\d-]{0,38})'
const REPO = '[\\w.-]{1,100}'

/** Reads a link to a GitHub profile or repository; also "jane" and "jane/app". Null if neither. */
export function parseGithubLink(text: string): GithubLink | null {
  const plain = text.trim()
  const match =
    new RegExp(`^(?:https?://)?(?:www\\.)?github\\.com/(${USER})(?:/(${REPO}))?(?:[/?#].*)?$`, 'i').exec(plain) ??
    new RegExp(`^@?(${USER})(?:/(${REPO}))?$`, 'i').exec(plain)
  if (!match) return null
  const repo = match[2]?.replace(/\.git$/i, '')
  return repo ? { user: match[1], repo } : { user: match[1] }
}

/** The GitHub profile named in the contact details, as a link; empty without one. */
export function githubProfile(header: string) {
  const match = new RegExp(`github\\.com/(${USER})`, 'i').exec(header)
  return match ? `github.com/${match[1]}` : ''
}

const plainName = (text: string) => text.split(' | ')[0].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** The entry that is already about a repository: same link, or the same name. */
export function entryForRepo(section: DraftSection, id: string, name: string) {
  const sameRepo = (link: string) => {
    const parsed = parseGithubLink(link)
    return `${parsed?.user}/${parsed?.repo}`.toLowerCase() === id.toLowerCase()
  }
  const names = [name, id.split('/')[1]].map(plainName)
  const entries = section.entries ?? []
  return (
    entries.find((e) => sameRepo(e.organization)) ??
    entries.find((e) => plainName(e.title) !== '' && names.includes(plainName(e.title)))
  )
}
