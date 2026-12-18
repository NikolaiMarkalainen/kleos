import { extraction } from '../test/extractFixtures'
import { API_BASE_URL } from './client'
import { improveCv } from './improve'

describe('improveCv', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts the content and job ad as JSON', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ proposals: [] })))
    vi.stubGlobal('fetch', fetchMock)
    const { content } = extraction()

    await improveCv({ content, jobDescription: 'Rust developer' }, undefined, 'fi')

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${API_BASE_URL}/api/cv/improve?lang=fi`)
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json')
    expect(JSON.parse(init.body as string)).toEqual({ content, jobDescription: 'Rust developer' })
  })
})
