import { linkHref } from '../../utils/linkHref'
import { emptyEntry, type DraftEntry } from './draft'

const BULLET = /^\s*[•\-–—*▪●◦·]\s+/
const MONTH = String.raw`(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:tammi|helmi|maalis|huhti|touko|kesä|heinä|elo|syys|loka|marras|joulu)[a-zä]*)`
const DATE = String.raw`(?:(?:${MONTH}\.?\s+)?(?:19|20)\d{2}|\d{1,2}[./](?:\d{1,2}[./])?(?:19|20)\d{2})`
const NOW = String.raw`(?:present|now|today|current|ongoing|nykyhetki|nyt|nykyinen)`
const RANGE = new RegExp(String.raw`(?<![\p{L}\d])(${DATE})\s*[–—-]\s*(${DATE}|${NOW})?(?![\p{L}\d])`, 'iu')

/** Takes the first "01/2020 – 03/2022" out of a line. */
function takeDates(line: string) {
  const match = RANGE.exec(line)
  if (!match) return null
  const rest = `${line.slice(0, match.index)} ${line.slice(match.index + match[0].length)}`
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s|,–—-]+|[\s|,–—-]+$/g, '')
  return { start: match[1], end: match[2] ?? '', rest }
}

type Block = { lines: string[]; onlyDates: boolean; marked: boolean }

/** A block of lines, with whether it looks like the start of an entry. */
function readBlock(text: string): Block {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  const firstBullet = lines.findIndex((line) => BULLET.test(line))
  const top = firstBullet === -1 ? lines : lines.slice(0, firstBullet)
  return {
    lines,
    onlyDates: lines.length === 1 && takeDates(lines[0])?.rest === '',
    // Dates, "Name | Technologies" or a link: what follows a title, never a description.
    marked: top.some((line) => takeDates(line) || line.includes(' | ') || linkHref(line)),
  }
}

/** One point per line: joins lines that the page's width broke, and drops bullet marks. */
function points(lines: readonly string[]) {
  const out: string[] = []
  for (const line of lines) {
    const last = out.at(-1)
    const goesOn =
      last !== undefined &&
      !BULLET.test(line) &&
      !/[.!?:;]$/.test(last) &&
      (last.length > 60 || /^\p{Ll}/u.test(line))
    if (goesOn) out[out.length - 1] = last.endsWith('-') ? last + line : `${last} ${line}`
    else out.push(line.replace(BULLET, ''))
  }
  return out.join('\n')
}

function readEntry(lines: readonly string[]): DraftEntry {
  const entry = emptyEntry()
  const firstBullet = lines.findIndex((line) => BULLET.test(line))
  const top = firstBullet === -1 ? lines : lines.slice(0, firstBullet)
  const names: string[] = []
  for (const line of top) {
    const dates = entry.start ? null : takeDates(line)
    if (dates) {
      entry.start = dates.start
      entry.end = dates.end
      if (dates.rest) names.push(dates.rest)
    } else names.push(line)
  }
  entry.title = names.shift() ?? ''
  // After "Name | Technologies" comes a link or the description, not an employer.
  if (names.length > 0 && (!entry.title.includes(' | ') || linkHref(names[0]))) {
    entry.organization = names.shift() ?? ''
  }
  entry.bullets = points([...names, ...lines.slice(top.length)])
  return entry
}

/**
 * Splits a section's text into entries, without AI. A blank line starts a new one, unless the
 * text after it does not look like a start while others do: a PDF often has gaps inside an
 * entry. In each, dates are found by their form, the first line is the title, the second where
 * it was, and everything else goes in the description. No text is dropped.
 */
export function splitEntries(body: string): DraftEntry[] {
  const blocks = body.split(/\n\s*\n/).map(readBlock).filter((block) => block.lines.length > 0)
  const someMarked = blocks.some((block) => block.marked)
  const entries: DraftEntry[] = []
  blocks.forEach((block, index) => {
    const last = entries.at(-1)
    if (last && block.onlyDates && !last.start) {
      const dates = takeDates(block.lines[0])
      last.start = dates?.start ?? ''
      last.end = dates?.end ?? ''
      return
    }
    const starts =
      !last ||
      (!BULLET.test(block.lines[0]) &&
        (!someMarked || block.marked || (blocks[index + 1]?.onlyDates && last.start !== '')))
    if (starts) entries.push(readEntry(block.lines))
    else last.bullets = [last.bullets, points(block.lines)].filter(Boolean).join('\n')
  })
  return entries.length > 0 ? entries : [emptyEntry()]
}
