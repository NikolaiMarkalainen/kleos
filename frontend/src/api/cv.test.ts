import type { CvSections } from '../types/cv'
import { emptyChecklist, suggest } from '../test/cvFixtures'
import { API_BASE_URL, ApiError } from './client'
import { checkSections } from './cv'

const sections: CvSections = {
  rulesetVersion: 1,
  header: [],
  sections: [],
  language: 'en',
  checklist: emptyChecklist,
  suggestions: [suggest.addSection('summary')],
}

describe('checkSections', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts the PDF to the sections endpoint and returns its answer', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json(sections)))
    vi.stubGlobal('fetch', fetchMock)
    const file = new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' })

    await expect(checkSections(file)).resolves.toEqual(sections)

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${API_BASE_URL}/api/cv/sections?lang=en`)
    expect((init.body as FormData).get('file')).toBe(file)
  })

  it('asks for the feedback in the requested language', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json(sections)))
    vi.stubGlobal('fetch', fetchMock)
    await checkSections(new File(['%PDF-1.4'], 'cv.pdf'), undefined, 'fi')
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(url).toBe(`${API_BASE_URL}/api/cv/sections?lang=fi`)
  })

  it('shares the upload error codes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json({ error: { code: 'encrypted_pdf', message: 'locked' } }, { status: 422 }),
        ),
      ),
    )
    const error = await checkSections(new File(['x'], 'a.pdf')).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ code: 'encrypted_pdf', status: 422 })
  })
})
