import { API_BASE_URL } from './client'
import { extractCv } from './extract'

describe('extractCv', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts the PDF to the extract endpoint with the feedback language', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ ok: true })))
    vi.stubGlobal('fetch', fetchMock)
    const file = new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' })

    await extractCv(file)

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${API_BASE_URL}/api/cv/extract?lang=en`)
    expect((init.body as FormData).get('file')).toBe(file)
  })

  it('reports AI errors by code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json({ error: { code: 'ai_unavailable', message: 'no key' } }, { status: 503 }),
        ),
      ),
    )
    await expect(extractCv(new File(['x'], 'a.pdf'))).rejects.toMatchObject({
      code: 'ai_unavailable',
      status: 503,
    })
  })
})
