import { applyHeaderFix, checkHeader } from './headerCheck'

const problems = (header: string, language: 'en' | 'fi' = 'en') =>
  checkHeader(header, language).issues.map((i) => [i.problem, i.fix])

describe('checkHeader', () => {
  it('accepts details in a proper format', () => {
    const header =
      'Jane Mc-Example\nBackend engineer, Rust and Go services\njane.e+cv@example.co.uk\n+44 20 7946 0958\nEspoo, Suomi\nlinkedin.com/in/jane\nhttps://jane.dev'
    const { fine, issues } = checkHeader(header, 'en')
    expect(issues).toEqual([])
    expect(fine.map((f) => f.kind)).toEqual(['name', 'email', 'phone', 'location', 'link', 'link'])
  })

  it.each([
    ['JANE EXAMPLE', 'name_case', 'Jane Example'],
    ['matti-pekka ähtäri', 'name_case', 'Matti-Pekka Ähtäri'],
    ['Jane', 'name_single', undefined],
    ['jane@example.com', 'name_not_first', undefined],
    ['Curriculum Vitae', 'name_is_title', ''],
    ['Jane E\njane@example', 'email_invalid', undefined],
    ['Jane E\njane doe@example.com', 'email_invalid', undefined],
    ['Jane E\njane@gmial.com', 'email_typo', 'jane@gmail.com'],
    ['Jane E\nJane@Example.com', 'email_case', 'jane@example.com'],
    ['Jane E\n12345', 'phone_length', undefined],
    ['Jane E\n040 123 4567', 'phone_country', undefined],
    ['Jane E\n+358401234567', 'phone_spacing', '+358 40 123 4567'],
    ['Jane E\n+358 (0)40 1234567', 'phone_spacing', '+358 40 123 4567'],
    ['Jane E\nlinkedin.com/jane', 'linkedin_profile', undefined],
    ['Jane E\ngithub.com', 'link_invalid', undefined],
  ])('finds the problem in %j', (header, problem, fix) => {
    expect(problems(header)).toEqual([[problem, fix]])
  })

  it('offers the country code in a Finnish resume', () => {
    expect(problems('Jane E\nPuh. 040-1234567', 'fi')).toEqual([['phone_country', '+358 40 123 4567']])
  })

  it('puts fixes in, one detail per line', () => {
    const header = 'CV\nJane Example |\nDeveloper | jane@gmial.com | Espoo, Suomi'
    const { issues } = checkHeader(header, 'en')
    expect(issues.map((i) => i.problem)).toEqual(['several_on_line', 'name_is_title', 'email_typo'])
    const fixed = issues.reduce(applyHeaderFix, header)
    expect(fixed).toBe('Jane Example\nDeveloper\njane@gmail.com\nEspoo, Suomi')
    expect(checkHeader(fixed, 'en').issues).toEqual([])
  })
})
