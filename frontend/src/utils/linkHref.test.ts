import { linkHref } from './linkHref'

describe('linkHref', () => {
  it.each([
    ['jane@example.com', 'mailto:jane@example.com'],
    ['github.com/jane', 'https://github.com/jane'],
    [' www.jane.dev ', 'https://www.jane.dev'],
    ['https://jane.dev', 'https://jane.dev'],
    ['http://jane.github.io/app/', 'http://jane.github.io/app/'],
  ])('links %s', (text, href) => expect(linkHref(text)).toBe(href))

  it.each(['Node.js', 'ASP.NET', 'Example Corp', '+358 40 123 4567', 'see github.com/jane', 'javascript:alert(1)', ''])(
    'leaves "%s" as text',
    (text) => expect(linkHref(text)).toBeUndefined(),
  )
})
