/**
 * Where a piece of resume text links to, when all of it is an e-mail address or a web address
 * ("github.com/jane", "https://jane.dev"). Undefined for anything else. A bare name with a dot
 * needs a path, "www." or "https://" to count, since "Node.js" and "ASP.NET" are not addresses.
 */
export function linkHref(text: string): string | undefined {
  const plain = text.trim()
  if (/^[^\s@/:]+@[^\s@/]+\.[a-z]{2,}$/i.test(plain)) return `mailto:${plain}`
  if (/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(plain)) return plain
  if (/^www\.[^\s/]+\.[a-z]{2,}(?:\/\S*)?$/i.test(plain)) return `https://${plain}`
  if (/^[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}\/\S+$/i.test(plain)) return `https://${plain}`
  return undefined
}
