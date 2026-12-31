import { cvSections, section } from '../../test/cvFixtures'
import { extraction } from '../../test/extractFixtures'
import type { TranslatedItem } from '../../types/translate'
import { draftFromSections, type ResumeDraft } from './draft'
import { draftFromExtraction } from './organize'
import { editorReducer } from './review'
import { isOtherVersionStale, openNotes, textsToTranslate, translatedVersion } from './versions'

function organized(): ResumeDraft {
  const cv = cvSections({ sections: [section('experience', 'Experience', ['Engineer'])] })
  const draft = draftFromExtraction(extraction(), draftFromSections(cv, 'en'))
  return {
    ...draft,
    header: 'Jane Example\nSoftware Engineer\njane@example.com\n+358 40 000 0000\nHelsinki, Finland\ngithub.com/jane',
    headline: 'Software Engineer',
  }
}

const translate = (draft: ResumeDraft, change: Partial<TranslatedItem> = {}) =>
  translatedVersion(
    draft,
    textsToTranslate(draft).map((item) => ({
      ...item,
      text: `fi:${item.text}`,
      kept: false,
      toCheck: [],
      ...change,
    })),
  )

describe('language versions', () => {
  it('sends the headline and place, but no name, e-mail, phone number or link', () => {
    const sent = textsToTranslate(organized()).map((item) => item.text)
    expect(sent.slice(0, 2)).toEqual(['Software Engineer', 'Helsinki, Finland'])
    expect(sent.join('\n')).not.toMatch(/Jane|@|358|github/)
    expect(sent).toContain('Cut page load time by 35%')
    expect(sent).toContain('MY JOURNEY')
  })

  it('translates every line in place and names standard headings', () => {
    const version = translate(organized())
    expect(version.language).toBe('fi')
    expect(version.headline).toBe('fi:Software Engineer')
    expect(version.header.split('\n')[2]).toBe('jane@example.com')
    const jobs = version.sections.find((s) => s.kind === 'experience')
    expect(jobs?.heading).toBe('Työkokemus')
    expect(jobs?.entries?.[0].bullets).toBe(
      'fi:I built the billing service\nfi:Cut page load time by 35%',
    )
    expect(version.sections.at(-1)?.heading).toBe('fi:MY JOURNEY')
  })

  it('keeps bullet marks and blank lines', () => {
    const cv = cvSections({ sections: [section('summary', 'Summary', [])] })
    const draft = draftFromSections(cv, 'en')
    draft.sections[0].body = '• One\n\n- Two'
    expect(translate(draft).sections[0].body).toBe('• fi:One\n\n- fi:Two')
  })

  it('switches between versions, sharing the job ad and keeping edits apart', () => {
    const first = { ...organized(), jobAd: 'Old ad' }
    let draft = editorReducer(first, { type: 'addVersion', version: translate(first) })
    expect(draft.language).toBe('fi')
    expect(isOtherVersionStale(draft)).toBe(false)

    draft = editorReducer(draft, { type: 'jobAd', text: 'New ad' })
    draft = editorReducer(draft, { type: 'switchVersion' })
    expect(draft.language).toBe('en')
    expect(draft.jobAd).toBe('New ad')
    expect(draft.sections.map((s) => s.body)).toEqual(first.sections.map((s) => s.body))
    expect(isOtherVersionStale(draft)).toBe(false)

    draft = editorReducer(draft, { type: 'header', text: 'Jane Example\nArchitect' })
    expect(isOtherVersionStale(draft)).toBe(true)
    expect(draft.otherVersion?.header).toContain('fi:Software Engineer')
    expect(draft.otherVersion?.otherVersion).toBeUndefined()
  })

  it('keeps the other version when organizing is undone', () => {
    const first = organized()
    const again = editorReducer(first, { type: 'organize', draft: organized() })
    let draft = editorReducer(again, { type: 'addVersion', version: translate(again) })
    draft = editorReducer(draft, { type: 'switchVersion' })
    expect(editorReducer(draft, { type: 'undoOrganize' }).otherVersion?.language).toBe('fi')
  })

  it('lists a line to check until it is edited', () => {
    const version = translate(organized(), { toCheck: ['TES'] })
    const before = openNotes(version)
    expect(before).toContainEqual({ line: 'fi:Software Engineer', kept: false, terms: ['TES'] })
    const edited = editorReducer(version, { type: 'header', text: 'Jane Example\nInsinööri' })
    expect(openNotes(edited).length).toBeLessThan(before.length)
  })
})
