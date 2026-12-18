import { forgetUploadedFile, rememberUploadedFile, uploadedFileFor } from './uploadedFile'

describe('uploadedFile', () => {
  it('keeps the latest PDF for its report only', () => {
    const file = new File(['%PDF'], 'a.pdf')
    rememberUploadedFile('r1', file)
    expect(uploadedFileFor('r1')).toBe(file)
    expect(uploadedFileFor('r2')).toBeNull()
    forgetUploadedFile()
    expect(uploadedFileFor('r1')).toBeNull()
  })
})
