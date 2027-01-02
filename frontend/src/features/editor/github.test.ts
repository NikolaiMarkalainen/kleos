import { entryForRepo, githubProfile, parseGithubLink } from './github'
import { emptyEntry, type DraftSection } from './draft'

describe('github links', () => {
  it.each([
    ['https://github.com/jane/my-app', { user: 'jane', repo: 'my-app' }],
    ['github.com/jane/my.app.git', { user: 'jane', repo: 'my.app' }],
    ['https://www.github.com/jane/app/tree/main/src?x=1', { user: 'jane', repo: 'app' }],
    ['github.com/jane/', { user: 'jane' }],
    ['@jane', { user: 'jane' }],
    ['jane/app', { user: 'jane', repo: 'app' }],
    ['https://gitlab.com/jane/app', null],
    ['not a link', null],
  ])('reads %s', (link, expected) => {
    expect(parseGithubLink(link)).toEqual(expected)
  })

  it('takes the profile from the contact details', () => {
    expect(githubProfile('Jane\nhttps://github.com/jane-e\n')).toBe('github.com/jane-e')
    expect(githubProfile('Jane')).toBe('')
  })

  it('knows a project that is already there by link or name', () => {
    const entry = { ...emptyEntry(), title: 'My App | React' }
    const linked = { ...emptyEntry(), title: 'Other', organization: 'https://github.com/Jane/tool' }
    const section = { entries: [emptyEntry(), entry, linked] } as unknown as DraftSection
    expect(entryForRepo(section, 'jane/my-app', 'Something')).toBe(entry)
    expect(entryForRepo(section, 'jane/tool', 'Tool')).toBe(linked)
    expect(entryForRepo(section, 'jane/new', 'New')).toBeUndefined()
  })
})
