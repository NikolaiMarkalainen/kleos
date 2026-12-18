/** Largest photo file we read; the result is shrunk to a small JPEG anyway. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024

export type PhotoError = 'not_image' | 'too_large' | 'unreadable'

export class PhotoReadError extends Error {
  readonly code: PhotoError
  constructor(code: PhotoError) {
    super(code)
    this.name = 'PhotoReadError'
    this.code = code
  }
}

/** Size that fits `width`×`height` within `max` on its longest side, keeping the shape. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * Reads an image file into a small JPEG data URL (at most `max` px on its longest side),
 * small enough to keep in the browser tab. Throws a {@link PhotoReadError}.
 * Everything happens in the browser: the photo is never uploaded.
 */
export async function readPhoto(file: File, max = 600): Promise<string> {
  if (!file.type.startsWith('image/')) throw new PhotoReadError('not_image')
  if (file.size > MAX_PHOTO_BYTES) throw new PhotoReadError('too_large')
  try {
    const bitmap = await createImageBitmap(file)
    const size = fitWithin(bitmap.width, bitmap.height, max)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no 2d canvas')
    // White behind transparent images, since JPEG has no transparency.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(bitmap, 0, 0, size.width, size.height)
    bitmap.close()
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch {
    throw new PhotoReadError('unreadable')
  }
}
