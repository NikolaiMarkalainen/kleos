import { fitWithin, MAX_PHOTO_BYTES, PhotoReadError, readPhoto } from './image'

describe('fitWithin', () => {
  it('shrinks the longest side to the limit and keeps the shape', () => {
    expect(fitWithin(1200, 1600, 600)).toEqual({ width: 450, height: 600 })
    expect(fitWithin(3000, 1000, 600)).toEqual({ width: 600, height: 200 })
  })

  it('never enlarges a small image', () => {
    expect(fitWithin(300, 400, 600)).toEqual({ width: 300, height: 400 })
  })
})

describe('readPhoto', () => {
  it('rejects files that are not images', async () => {
    const error = await readPhoto(new File(['x'], 'cv.pdf', { type: 'application/pdf' })).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(PhotoReadError)
    expect(error).toMatchObject({ code: 'not_image' })
  })

  it('rejects images over the size limit before reading them', async () => {
    const big = new File(['x'], 'me.jpg', { type: 'image/jpeg' })
    Object.defineProperty(big, 'size', { value: MAX_PHOTO_BYTES + 1 })
    await expect(readPhoto(big)).rejects.toMatchObject({ code: 'too_large' })
  })

  it('reports an image the browser cannot decode as unreadable', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.reject(new Error('bad data'))))
    await expect(
      readPhoto(new File(['nope'], 'me.png', { type: 'image/png' })),
    ).rejects.toMatchObject({ code: 'unreadable' })
    vi.unstubAllGlobals()
  })
})
