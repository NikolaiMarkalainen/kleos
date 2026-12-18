import type { ParsedPdf } from '../types/pdf'
import { API_BASE_URL, ApiError } from './client'
import { parsePdf } from './pdf'
import { MAX_PDF_BYTES } from './upload'

const parsed: ParsedPdf = {
  pageCount: 1,
  pages: [
    {
      number: 1,
      width: 595,
      height: 842,
      blocks: [],
      text: 'Jane Example',
      streamText: 'Jane Example',
    },
  ],
  hasExtractableText: true,
}

function pdfFile(size = 100) {
  return new File([new Uint8Array(size)], 'resume.pdf', { type: 'application/pdf' })
}

function mockFetch(response: Response | Promise<Response>) {
  const fetchMock = vi.fn(() => Promise.resolve(response))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function expectApiError(promise: Promise<unknown>, code: string, status: number) {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ code, status })
}

describe('parsePdf', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts the file as multipart form data and returns the parsed PDF', async () => {
    const fetchMock = mockFetch(Response.json(parsed))
    const file = pdfFile()

    await expect(parsePdf(file)).resolves.toEqual(parsed)

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${API_BASE_URL}/api/pdf/parse`)
    expect(init.method).toBe('POST')
    expect((init.body as FormData).get('file')).toBe(file)
    expect(init.headers).toBeUndefined()
  })

  it("turns the API's error body into an ApiError with its code", async () => {
    mockFetch(
      Response.json(
        { error: { code: 'not_pdf', message: 'the file is not a PDF' } },
        { status: 415 },
      ),
    )
    await expectApiError(parsePdf(pdfFile()), 'not_pdf', 415)
  })

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    await expectApiError(parsePdf(pdfFile()), 'network_error', 0)
  })

  it('reports an answer it does not understand', async () => {
    mockFetch(new Response('<html>Bad gateway</html>', { status: 502 }))
    await expectApiError(parsePdf(pdfFile()), 'unexpected_response', 502)
  })

  it('rejects a too-large file without sending it', async () => {
    const fetchMock = mockFetch(Response.json(parsed))
    await expectApiError(parsePdf(pdfFile(MAX_PDF_BYTES + 1)), 'file_too_large', 413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lets an abort pass through untouched', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new DOMException('aborted', 'AbortError'))),
    )
    await expect(parsePdf(pdfFile())).rejects.toMatchObject({ name: 'AbortError' })
  })
})
