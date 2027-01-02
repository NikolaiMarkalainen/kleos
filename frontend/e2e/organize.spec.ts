import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

/** A one-page text PDF with made-up content ("Jane Example"); no real person. */
const SAMPLE_RESUME = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sample-resume.pdf',
)

/**
 * What the AI step would answer for the sample resume. The AI is mocked here: the test
 * server has no API key, and real calls would cost money and vary between runs.
 */
const organized = {
  rulesetVersion: 4,
  language: 'en',
  content: {
    name: 'Jane Example',
    headline: null,
    contact: { email: 'jane@example.com', phone: null, location: null, linkedin: null, websites: [] },
    summary: null,
    experience: [
      {
        title: 'Software Engineer',
        employer: 'Example Corp',
        location: null,
        start: 'Jan 2022',
        end: 'Mar 2024',
        highlights: [],
      },
    ],
    education: [],
    skills: ['TypeScript', 'React', 'Rust'],
    languages: [],
    certifications: [],
    projects: [],
    otherSections: [],
  },
  removed: [],
  findings: [
    {
      ruleId: 'content.experience_no_highlights',
      severity: 'suggestion',
      path: 'experience[0]',
      subject: 'Software Engineer',
      title: 'Add what you achieved in this job',
      why: 'Results show what you can do.',
      fix: 'Add two to four highlights, with numbers where you can.',
    },
  ],
  usage: { task: 'cv_extract', model: 'test', inputTokens: 1, outputTokens: 1 },
}

/** Opens a tab of the editor. */
const openTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Editor' }).getByRole('button', { name }).click()
/** Opens a part of the resume from the list of parts; on a phone that list is behind an open part. */
async function openPart(page: Page, name: string | RegExp) {
  const done = page.getByRole('button', { name: 'Done', exact: true })
  if (await done.isVisible()) await done.click()
  await page.getByRole('navigation', { name: 'Parts of your resume' }).getByRole('button', { name }).click()
}

async function openEditor(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  await page.goto('/')
  await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
  await page.getByRole('button', { name: 'Edit your resume' }).click()
  return page.getByRole('region', { name: 'Sort into fields' })
}

for (const width of [360, 1280]) {
  test(`organizes the resume into fields at ${width}px`, async ({ page }) => {
    await page.route('**/api/cv/extract**', (route) => route.fulfill({ json: organized }))
    const panel = await openEditor(page, width)

    await panel.getByRole('button', { name: /Organize into fields/ }).click()
    await expect(panel).toContainText('Organized into fields')
    await openPart(page, /experience/i)
    await page.getByRole('button', { name: 'Edit Software Engineer' }).click()
    await expect(page.getByRole('textbox', { name: 'Job title' })).toHaveValue('Software Engineer')
    await expect(page.getByRole('textbox', { name: 'Employer' })).toHaveValue('Example Corp')
    await openPart(page, 'Overview')

    const preview = page.getByRole('article', { name: 'Resume preview' })
    await expect(preview.getByText('Jan 2022 – Mar 2024')).toBeVisible()

    const suggestions = page.getByRole('region', { name: 'Suggestions' })
    await expect(suggestions).toContainText('0 of 7 fixed')
    await suggestions.getByRole('button', { name: 'Go to the entry' }).click()
    await expect(page.getByRole('textbox', { name: 'Job title' })).toBeFocused()
    await page.getByRole('textbox', { name: 'Job description' }).fill('Shipped the billing service')
    await openPart(page, 'Overview')
    await expect(suggestions).toContainText('1 of 7 fixed')
    await expect(preview.getByRole('listitem').first()).toHaveText('Shipped the billing service')

    // The organized draft survives a reload; the PDF itself is not kept.
    await page.reload()
    await openPart(page, /experience/i)
    await page.getByRole('button', { name: 'Edit Software Engineer' }).click()
    await expect(page.getByRole('textbox', { name: 'Job description' })).toHaveValue(
      'Shipped the billing service',
    )
    await openPart(page, 'Overview')
    await page.getByRole('button', { name: 'Undo organizing' }).click()
    await expect(page.getByRole('textbox', { name: 'Job title' })).toHaveCount(0)
    await expect(panel.getByText(/we need your PDF again/)).toBeVisible()

    // Nothing overflows sideways on a phone.
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth')
    expect(scrollWidth).toBeLessThanOrEqual(width)
  })
}

test('explains when the server has no AI', async ({ page }) => {
  // Mocked too: with an API key set, the real server would make a paid call here.
  await page.route('**/api/cv/extract**', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: 'ai_unavailable', message: 'AI features are not available right now' } },
    }),
  )
  const panel = await openEditor(page, 1280)
  await panel.getByRole('button', { name: /Organize into fields/ }).click()
  await expect(panel.getByRole('alert')).toHaveText(/isn't available right now/)
  await openPart(page, /experience/i)
  await expect(page.getByRole('textbox', { name: 'Text' }).first()).toBeVisible()
})

/** What the improve step would answer for the organized sample resume (mocked, like above). */
const improved = {
  language: 'en',
  proposals: [
    {
      id: 'p1',
      path: 'summary',
      original: null,
      proposed: 'Software engineer working with TypeScript, React and Rust.',
      reason: 'A short summary tells recruiters who you are.',
      basedOn: ['experience[0]', 'skills'],
    },
  ],
  questions: [{ path: 'skills', question: 'The job asks for Kubernetes. Have you used it?' }],
  rejected: [],
  jobMatch: {
    score: 40,
    requiredFound: 1,
    requiredTotal: 2,
    preferredFound: 0,
    preferredTotal: 0,
    keywords: [
      { term: 'Kubernetes', kind: 'hard_skill', importance: 'required', found: false, matchedAs: null, foundIn: [] },
      { term: 'TypeScript', kind: 'hard_skill', importance: 'required', found: true, matchedAs: null, foundIn: ['skills[0]'] },
    ],
  },
  usage: { task: 'cv_improve', model: 'test', inputTokens: 1, outputTokens: 1 },
}

for (const width of [360, 1280]) {
  test(`tailors to a job ad and reviews rewrites at ${width}px`, async ({ page }) => {
    await page.route('**/api/cv/extract**', (route) => route.fulfill({ json: organized }))
    let sent: { jobDescription?: string } = {}
    await page.route('**/api/cv/improve**', (route) => {
      sent = route.request().postDataJSON()
      return route.fulfill({ json: improved })
    })
    // Straight from the report: one click sorts the resume, then tailors it.
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
    await page.getByRole('textbox', { name: 'Job ad' }).fill('Kubernetes and TypeScript')
    await page.getByRole('button', { name: 'Tailor my resume' }).click()
    const tailor = page.getByRole('region', { name: 'Tailor to a job' })

    const match = tailor.getByRole('region', { name: 'Job match' })
    await expect(match).toContainText('40 of 100')
    await expect(match).toContainText('Weak match')
    await expect(match).toContainText('Kubernetes')
    expect(sent.jobDescription).toBe('Kubernetes and TypeScript')

    // The preview shows the suggestion, but a PDF only gets it once accepted.
    const shown = page.getByRole('article', { name: 'Resume preview' })
    await expect(shown).toContainText('Software engineer working with TypeScript')
    await page.emulateMedia({ media: 'print' })
    await expect(shown).toBeVisible()
    await expect(shown).not.toContainText('Software engineer working with TypeScript')
    await page.emulateMedia({ media: 'screen' })

    const review = tailor.getByRole('region', { name: 'Suggested rewrites' })
    await review.getByRole('button', { name: 'Accept: Summary (new)' }).click()
    await expect(review).toContainText('1 of 1 reviewed')
    const preview = page.getByRole('article', { name: 'Resume preview' })
    await expect(preview.getByRole('heading', { name: 'Summary' })).toBeVisible()
    await expect(preview).toContainText('Software engineer working with TypeScript')

    // Decisions and the job ad survive a reload.
    await page.reload()
    await openTab(page, 'Tailor to a job')
    await expect(page.getByRole('region', { name: 'Suggested rewrites' })).toContainText('1 of 1 reviewed')
    await expect(page.getByRole('textbox', { name: 'Job ad (optional)' })).toHaveValue(
      'Kubernetes and TypeScript',
    )

    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth')
    expect(scrollWidth).toBeLessThanOrEqual(width)
  })
}

for (const width of [360, 1280]) {
  test(`makes a Finnish version and cover letters at ${width}px`, async ({ page }) => {
    await page.addInitScript('window.print = () => {}')
    await page.route('**/api/cv/extract**', (route) => route.fulfill({ json: organized }))
    await page.route('**/api/cv/translate', (route) => {
      const { items, to } = route.request().postDataJSON() as {
        items: { path: string; text: string }[]
        to: string
      }
      expect(to).toBe('fi')
      expect(JSON.stringify(items)).not.toContain('jane@example.com')
      return route.fulfill({
        json: {
          items: items.map((item) => ({
            ...item,
            text: item.text === 'Software Engineer' ? 'Ohjelmistokehittäjä' : item.text,
            kept: item.text === 'Jan 2022',
            toCheck: [],
          })),
          usage: {},
        },
      })
    })
    let sent: { jobDescription?: string; motivation?: string } = {}
    await page.route('**/api/cv/cover-letter', (route) => {
      sent = route.request().postDataJSON()
      return route.fulfill({
        json: {
          fi: { subject: 'Hakemus', body: 'Hei,\n\nOsaan Rustia.\n\nTerveisin', toCheck: [] },
          en: { subject: 'Application', body: 'Hello,\n\nI know Kafka.\n\nRegards', toCheck: ['Kafka'] },
          usage: {},
        },
      })
    })
    const panel = await openEditor(page, width)
    await panel.getByRole('button', { name: /Organize into fields/ }).click()
    await expect(panel).toContainText('Organized into fields')

    await openTab(page, 'Finnish copy')
    await page.getByRole('button', { name: /Create Finnish copy/ }).click()
    const preview = page.getByRole('article', { name: 'Resume preview' })
    await expect(preview).toHaveAttribute('lang', 'fi')
    await expect(preview).toContainText('Ohjelmistokehittäjä')
    await expect(page.getByText('1 line to check')).toBeVisible()
    await page.getByRole('radio', { name: 'English' }).first().check()
    await expect(preview).toContainText('Software Engineer')
    await expect(page.getByText('Your Finnish copy matches this text.')).toBeVisible()

    const letter = page.getByRole('region', { name: 'Cover letter', exact: true })
    // The switch in the top bar does the same from any tab.
    const versions = page.getByRole('group', { name: 'Version to edit and print' }).first()
    await versions.getByRole('button', { name: 'Finnish' }).click()
    await expect(preview).toContainText('Ohjelmistokehittäjä')
    await versions.getByRole('button', { name: 'English' }).click()
    await openTab(page, 'Cover letter')
    await expect(letter.getByRole('button', { name: /Write cover letters/ })).toBeDisabled()
    await letter.getByRole('textbox', { name: 'Job ad for the letter' }).fill('Rust developer')
    await openTab(page, 'Tailor to a job')
    await expect(page.getByRole('textbox', { name: 'Job ad (optional)' })).toHaveValue('Rust developer')
    await openTab(page, 'Cover letter')
    await letter.getByRole('textbox', { name: /Why do you want/ }).fill('I like trains')
    await letter.getByRole('button', { name: /Write cover letters/ }).click()
    await expect(letter.getByRole('textbox', { name: 'Letter', exact: true })).toHaveValue(/I know Kafka/)
    await expect(letter).toContainText('check these: Kafka')
    expect(sent).toMatchObject({ jobDescription: 'Rust developer', motivation: 'I like trains' })

    // Edits stay with their language, also after a reload.
    await letter.getByRole('radio', { name: /Finnish/ }).check()
    await letter.getByRole('textbox', { name: 'Subject' }).fill('Hakemus: kehittäjä')
    await page.reload()
    await openTab(page, 'Cover letter')
    await letter.getByRole('radio', { name: /Finnish/ }).check()
    await expect(letter.getByRole('textbox', { name: 'Subject' })).toHaveValue('Hakemus: kehittäjä')

    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth')
    expect(scrollWidth).toBeLessThanOrEqual(width)

    // The letter's PDF has the letter only, then the resume prints again.
    await letter.getByRole('button', { name: 'Save letter as PDF' }).click()
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByRole('heading', { name: 'Hakemus: kehittäjä' })).toBeVisible()
    await expect(preview).toBeHidden()
    expect(await page.title()).toMatch(/_Cover_letter_FI$/)
    await page.evaluate("window.dispatchEvent(new Event('afterprint'))")
    await expect(preview).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Hakemus: kehittäjä' })).toHaveCount(0)
  })
}

test('adds a job by hand, and a project from a GitHub link', async ({ page }) => {
  await page.route('**/api/cv/projects**', (route) =>
    route.fulfill({
      json: {
        projects: [
          {
            id: 'jane/chess',
            name: 'Chess',
            technologies: ['TypeScript'],
            highlights: ['Built a chess game.'],
            toCheck: [],
          },
        ],
        usage: { task: 'project_descriptions', model: 'test', inputTokens: 1, outputTokens: 1 },
      },
    }),
  )
  await openEditor(page, 360)
  const preview = page.getByRole('article', { name: 'Resume preview' })

  await openPart(page, /experience/i)
  await page.getByRole('button', { name: 'Edit as separate entries' }).click()
  await page.getByRole('button', { name: 'Add a job' }).click()
  await expect(page.getByRole('textbox', { name: 'Start' }).last()).toBeFocused()
  await page.keyboard.type('01/2020')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(preview).toContainText('01/2020')

  await page.getByRole('combobox', { name: 'Add a section' }).selectOption('projects')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  // A new section opens at its first entry; the GitHub tool is one step up.
  await page.getByRole('button', { name: 'Back to Projects' }).click()
  const github = page.getByRole('region', { name: 'Describe a project from GitHub' })
  await github.getByRole('textbox', { name: 'GitHub link' }).fill('github.com/jane/chess')
  await github.getByRole('button', { name: 'Look up' }).click()
  await github.getByRole('button', { name: 'Add to my projects' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(preview).toContainText('Built a chess game.')
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - window.innerWidth',
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('writes a profile on request and checks the contact details', async ({ page }) => {
  await page.route('**/api/cv/profile**', (route) =>
    route.fulfill({
      json: {
        text: 'Engineer who ships in Rust.',
        reason: 'Leads with Rust.',
        toCheck: [],
        usage: { task: 'cv_profile', model: 'test', inputTokens: 1, outputTokens: 1 },
      },
    }),
  )
  await openEditor(page, 360)
  const preview = page.getByRole('article', { name: 'Resume preview' })

  await openPart(page, 'Contact details')
  await page.getByRole('textbox', { name: 'Name and contact details' }).fill('JANE EXAMPLE\njane@gmial.com')
  const checks = page.getByRole('region', { name: 'Name and contact details check' })
  await checks.getByRole('button', { name: 'Change to Jane Example' }).click()
  await checks.getByRole('button', { name: 'Change to jane@gmail.com' }).click()
  await expect(checks.getByRole('button')).toHaveCount(0)
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(preview).toContainText('jane@gmail.com')

  const add = page.getByRole('combobox', { name: 'Add a section' })
  if (await add.locator('option[value="summary"]').count()) {
    await add.selectOption('summary')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
  }
  const writer = page.getByRole('region', { name: 'Write my profile with AI' })
  await writer.getByRole('textbox', { name: /What should it say/ }).fill('Short')
  await writer.getByRole('button', { name: 'Write my profile' }).click()
  await writer.getByRole('button', { name: 'Use this profile' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(preview).toContainText('Engineer who ships in Rust.')
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - window.innerWidth',
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
