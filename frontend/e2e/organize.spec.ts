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
    await expect(page.getByRole('textbox', { name: 'Job title' })).toHaveValue('Software Engineer')
    await expect(page.getByRole('textbox', { name: 'Employer' })).toHaveValue('Example Corp')

    const preview = page.getByRole('article', { name: 'Resume preview' })
    await expect(preview.getByText('Jan 2022 – Mar 2024')).toBeVisible()

    const suggestions = page.getByRole('region', { name: 'Suggestions' })
    await expect(suggestions).toContainText('0 of 7 fixed')
    await suggestions.getByRole('button', { name: 'Go to the entry' }).click()
    await expect(page.getByRole('textbox', { name: 'Job title' })).toBeFocused()
    await page.getByRole('textbox', { name: 'Highlights' }).fill('Shipped the billing service')
    await expect(suggestions).toContainText('1 of 7 fixed')
    await expect(preview.getByRole('listitem').first()).toHaveText('Shipped the billing service')

    // The organized draft survives a reload; the PDF itself is not kept.
    await page.reload()
    await expect(page.getByRole('textbox', { name: 'Highlights' })).toHaveValue(
      'Shipped the billing service',
    )
    await page.getByRole('button', { name: 'Undo organizing' }).click()
    await expect(page.getByRole('textbox', { name: 'Job title' })).toHaveCount(0)
    await expect(page.getByText(/we need your PDF again/)).toBeVisible()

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
    const panel = await openEditor(page, width)
    await panel.getByRole('button', { name: /Organize into fields/ }).click()

    const tailor = page.getByRole('region', { name: 'Tailor to a job' })
    await tailor.getByRole('textbox', { name: 'Job ad (optional)' }).fill('Kubernetes and TypeScript')
    await tailor.getByRole('button', { name: /Check match/ }).click()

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

    await page.getByRole('button', { name: /Create Finnish version/ }).click()
    const preview = page.getByRole('article', { name: 'Resume preview' })
    await expect(preview).toHaveAttribute('lang', 'fi')
    await expect(preview).toContainText('Ohjelmistokehittäjä')
    await expect(page.getByText('1 line to check')).toBeVisible()
    await page.getByRole('radio', { name: 'English' }).first().check()
    await expect(preview).toContainText('Software Engineer')
    await expect(page.getByText('Your Finnish version matches this text.')).toBeVisible()

    const letter = page.getByRole('region', { name: 'Cover letter' })
    await expect(letter).toContainText('Paste a job ad')
    await page.getByRole('textbox', { name: 'Job ad (optional)' }).fill('Rust developer')
    await letter.getByRole('textbox', { name: /Why do you want/ }).fill('I like trains')
    await letter.getByRole('button', { name: /Write cover letters/ }).click()
    await expect(letter.getByRole('textbox', { name: 'Letter' })).toHaveValue(/I know Kafka/)
    await expect(letter).toContainText('check these: Kafka')
    expect(sent).toMatchObject({ jobDescription: 'Rust developer', motivation: 'I like trains' })

    // Edits stay with their language, also after a reload.
    await letter.getByRole('radio', { name: /Finnish/ }).check()
    await letter.getByRole('textbox', { name: 'Subject' }).fill('Hakemus: kehittäjä')
    await page.reload()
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
