import { documentTitle, printAs } from './printAs'

describe('printAs', () => {
  it('names the file while printing and puts the title back', () => {
    document.title = 'Kleos'
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const onDone = vi.fn()
    printAs('Jane_CV', onDone)
    expect(print).toHaveBeenCalledOnce()
    expect(document.title).toBe('Jane_CV')
    window.dispatchEvent(new Event('afterprint'))
    expect(document.title).toBe('Kleos')
    expect(onDone).toHaveBeenCalledOnce()
    print.mockRestore()
  })

  it('makes a safe file name', () => {
    expect(documentTitle('Jäne Example ', 'CV', 'fi')).toBe('Jäne_Example_CV_FI')
    expect(documentTitle('', 'Cover_letter', 'en')).toBe('Cover_letter_EN')
  })
})
