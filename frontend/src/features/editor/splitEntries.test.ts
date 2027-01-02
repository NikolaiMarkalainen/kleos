import { splitEntries } from './splitEntries'

const fields = (body: string) => splitEntries(body).map(({ id: _id, ...rest }) => rest)

describe('splitEntries', () => {
  it('finds dates, title, place and description in each block', () => {
    expect(
      fields(
        'Developer 01/2020 – 03/2022\nAcme Oy, Helsinki\n• Built billing\n• Cut costs\n\nSuunnittelija\nFirma (toukokuu 2018 - nykyhetki)\nTeki kaikkea\n\n• Extra point',
      ),
    ).toEqual([
      {
        title: 'Developer', organization: 'Acme Oy, Helsinki', location: '',
        start: '01/2020', end: '03/2022', bullets: 'Built billing\nCut costs',
      },
      {
        title: 'Suunnittelija', organization: 'Firma', location: '',
        start: 'toukokuu 2018', end: 'nykyhetki', bullets: 'Teki kaikkea\nExtra point',
      },
    ])
  })

  it('keeps the parts of an entry together when the PDF has gaps in it', () => {
    const school = fields('Engineer\nTech School\n\n08/2021 – 12/2024\n\nAlgorithms, web\n\nCook\nFood School\n\n2015 – 2018')
    expect(school.map((e) => [e.title, e.organization, e.start, e.bullets])).toEqual([
      ['Engineer', 'Tech School', '08/2021', 'Algorithms, web'],
      ['Cook', 'Food School', '2015', ''],
    ])

    const long = 'Built a tool that reads a whole resume and compares it with the'
    const projects = fields(
      `App | Rust, React\ngithub.com/jane/app\n\n${long}\njob ad.\n• Fast\n\nThesis | C#\nMade test data.`,
    )
    expect(projects.map((e) => [e.title, e.organization, e.bullets])).toEqual([
      ['App | Rust, React', 'github.com/jane/app', `${long} job ad.\nFast`],
      ['Thesis | C#', '', 'Made test data.'],
    ])
  })

  it('gives one empty entry for no text', () => {
    expect(fields(' \n ')).toHaveLength(1)
  })
})
