import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

/** A one-page text PDF with made-up content ("Jane Example"); no real person. */
const SAMPLE_RESUME = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sample-resume.pdf',
)

/** Opens a tab of the editor. */
const openTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Editor' }).getByRole('button', { name }).click()
/** Opens a part of the resume from the list of parts; on a phone that list is behind an open part. */
async function openPart(page: Page, name: string | RegExp) {
  const done = page.getByRole('button', { name: 'Done', exact: true })
  if (await done.isVisible()) await done.click()
  await page.getByRole('navigation', { name: 'Parts of your resume' }).getByRole('button', { name }).click()
}

const viewports = [
  { name: 'mobile', width: 360, height: 740 },
  { name: 'desktop', width: 1280, height: 800 },
]

for (const { name, width, height } of viewports) {
  test.describe(`resume editor against the real API on ${name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
      await page.getByRole('button', { name: 'Edit your resume' }).click()
    })

    test('edits the uploaded resume and fixes the report suggestions', async ({ page }) => {
      await expect(page).toHaveURL(/\/edit$/)
      await expect(page.getByRole('heading', { level: 1, name: 'Edit your resume' })).toBeFocused()
      const preview = page.getByRole('article', { name: 'Resume preview' })
      await expect(preview).toContainText('Jane Example')
      await expect(preview).toContainText('Software Engineer, Example Corp, Jan 2022 - Mar 2024')

      const suggestions = page.getByRole('region', { name: 'Suggestions' })
      await expect(suggestions).toContainText('0 of 6 fixed')
      // Each new section opens, ready to fill in.
      await page.getByRole('button', { name: 'Add Education section' }).click()
      await expect(page.getByRole('textbox', { name: 'Start' })).toBeFocused()
      await expect(suggestions).toBeHidden()
      await openPart(page, 'Overview')
      await page.getByRole('button', { name: 'Add Summary section' }).click()
      await openPart(page, 'Overview')
      await expect(suggestions).toContainText('2 of 6 fixed')

      // Contact details: phone and LinkedIn are checked; location is marked done by hand.
      await page.getByRole('button', { name: 'Go to contact details' }).first().click()
      const contact = page.getByRole('textbox', { name: 'Name and contact details' })
      await expect(contact).toBeFocused()
      await contact.fill('Jane Example\njane@example.com\n+358 40 000 0000\nlinkedin.com/in/jane-example')
      await openPart(page, 'Overview')
      await expect(suggestions).toContainText('4 of 6 fixed')
      await page.getByRole('button', { name: 'Mark as done' }).click()
      await expect(suggestions).toContainText('5 of 6 fixed')

      const headings = preview.getByRole('heading')
      await expect(headings).toHaveText(['Summary', 'Experience', 'Education', 'Skills'])
      await expect(preview).toContainText('+358 40 000 0000')

      await openPart(page, 'Summary')
      await page.getByRole('textbox', { name: 'Text' }).fill('Engineer who ships.')
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(preview).toContainText('Engineer who ships.')

      const overflow = await page.evaluate(
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      )
      expect(overflow).toBe(0)
    })

    test('is its own page, and keeps the edits across back, forward and reload', async ({ page }) => {
      await expect(page).toHaveURL(/\/edit$/)
      await expect(page).toHaveTitle('Edit your resume · Kleos')
      await expect(page.getByRole('button', { name: 'Upload your resume' })).toHaveCount(0)
      const education = page
        .getByRole('article', { name: 'Resume preview' })
        .getByRole('heading', { name: 'Education' })
      await page.getByRole('button', { name: 'Add Education section' }).click()
      await expect(page.getByRole('textbox', { name: 'Start' })).toBeFocused()

      // The editor's own back button returns to the report.
      await page.getByRole('button', { name: /Back to your report|Report/ }).click()
      await expect(page).toHaveURL(/\/$/)
      const edit = page.getByRole('button', { name: 'Edit your resume' })
      await expect(edit).toBeFocused()
      await expect(edit).toBeInViewport()

      // The browser's back and forward buttons work too.
      await page.goBack()
      await expect(page).toHaveURL(/\/edit$/)
      await expect(education).toBeVisible()
      await page.goBack()
      await expect(page.getByRole('region', { name: 'Your report sample-resume.pdf' })).toBeVisible()
      await page.goForward()

      await page.reload()
      await expect(education).toBeVisible()
    })
  })
}

test('clicking the resume opens that part beside it, and printing ignores it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
  await page.getByRole('button', { name: 'Edit your resume' }).click()
  const preview = page.getByRole('article', { name: 'Resume preview' })
  const contact = page.getByRole('textbox', { name: 'Name and contact details' })
  const text = page.getByRole('textbox', { name: 'Text' })
  await expect(contact).toBeHidden()
  await expect(text).toBeHidden()

  await preview.getByText('Jane Example').click()
  await expect(contact).toBeVisible()
  await preview.getByText('Software Engineer, Example Corp').click()
  await expect(text).toBeVisible()
  await expect(contact).toBeHidden()
  await expect(text).toBeInViewport()
  const selected = preview.locator('[data-selected]')
  await expect(selected).toHaveCSS('outline-style', 'solid')

  await page.emulateMedia({ media: 'print' })
  await expect(selected).toHaveCSS('outline-style', 'none')
  await expect(selected).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(text).toBeHidden()
})

test('printing from a phone with a part open shows the resume', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
  await page.getByRole('button', { name: 'Edit your resume' }).click()
  // Every tab fits, without scrolling sideways.
  for (const name of ['Edit', 'Tailor to a job', 'Cover letter', 'Finnish copy']) {
    await expect(
      page.getByRole('navigation', { name: 'Editor' }).getByRole('button', { name }),
    ).toBeInViewport({ ratio: 1 })
  }
  await openPart(page, 'Experience')
  const preview = page.getByRole('article', { name: 'Resume preview' })
  await expect(preview).toBeHidden()
  await page.emulateMedia({ media: 'print' })
  await expect(preview).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Text' })).toBeHidden()
})

test('printing shows only the resume', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
  await page.getByRole('button', { name: 'Edit your resume' }).click()
  await page.emulateMedia({ media: 'print' })

  await expect(page.getByRole('article', { name: 'Resume preview' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Edit your resume' })).toBeHidden()
  await expect(page.getByRole('region', { name: 'Suggestions' })).toBeHidden()
  await expect(page.getByRole('button', { name: /Print or save as PDF/ })).toBeHidden()
})

test('a long resume scrolls inside the preview on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
  await page.getByRole('button', { name: 'Edit your resume' }).click()
  const longText = Array.from({ length: 60 }, (_, i) => `• Achievement number ${i + 1}`).join('\n')
  await openPart(page, 'Experience')
  await page.getByRole('textbox', { name: 'Text' }).fill(longText)

  // The preview is a column that fits the window and scrolls on its own.
  const scroller = page.getByRole('region', { name: 'Preview' })
  await expect
    .poll(async () => {
      const box = await scroller.boundingBox()
      return box!.y + box!.height
    })
    .toBeLessThanOrEqual(800)
  await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(page.getByText('Achievement number 60', { exact: true })).toBeInViewport()
})

test('/edit without a resume leads back to the upload', async ({ page }) => {
  await page.goto('/edit')
  await expect(page.getByRole('heading', { level: 1, name: 'No resume to edit yet' })).toBeVisible()
  await page.getByRole('button', { name: 'Go to upload' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Upload your resume' }).first()).toBeVisible()
})

/** A plain color gradient (no person), standing in for a photo. */
const SAMPLE_PHOTO = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sample-photo.png',
)

test('adds an optional photo beside the name, kept after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
  await page.getByRole('button', { name: 'Edit your resume' }).click()

  const preview = page.getByRole('article', { name: 'Resume preview' })
  await openPart(page, 'Contact details')
  const toggle = page.getByRole('checkbox', { name: 'Add a photo to my resume' })
  await expect(toggle).not.toBeChecked()
  await expect(toggle).toHaveAccessibleDescription(/In the US, UK and Canada, leave it out/)
  await expect(preview.getByRole('img')).toHaveCount(0)

  await toggle.check()
  await page.getByTestId('photo-file-input').setInputFiles(SAMPLE_PHOTO)
  const photo = preview.getByRole('img', { name: 'Your photo' })
  await expect(photo).toBeVisible()
  // Shrunk to a small JPEG in the browser.
  expect(await photo.getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/)

  await page.reload()
  await expect(photo).toBeVisible()

  await openPart(page, 'Contact details')
  await page.getByRole('button', { name: 'Remove photo' }).click()
  await expect(preview.getByRole('img')).toHaveCount(0)

  await page.getByTestId('photo-file-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a photo'),
  })
  await expect(page.getByRole('alert')).toContainText("That file isn't an image.")
})

test('writes the resume in Finnish, kept after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await page.getByTestId('resume-file-input').setInputFiles(SAMPLE_RESUME)
  await page.getByRole('button', { name: 'Edit your resume' }).click()

  const preview = page.getByRole('article', { name: 'Resume preview' })
  await openTab(page, 'Finnish copy')
  await page.getByText('This resume is in English. Not right?').click()
  await page.getByRole('radio', { name: 'Finnish (Suomi)' }).check()
  await openTab(page, 'Edit')
  await page.getByRole('button', { name: 'Add Education section' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(preview.getByRole('heading')).toHaveText(['Työkokemus', 'Koulutus', 'Osaaminen'])
  await expect(preview).toHaveAttribute('lang', 'fi')

  await page.reload()
  await openTab(page, 'English copy')
  await page.getByText('This resume is in Finnish. Not right?').click()
  await expect(page.getByRole('radio', { name: 'Finnish (Suomi)' })).toBeChecked()
  await expect(preview.getByRole('heading')).toHaveText(['Työkokemus', 'Koulutus', 'Osaaminen'])

  await page.getByRole('radio', { name: 'English' }).check()
  await expect(preview.getByRole('heading')).toHaveText(['Experience', 'Education', 'Skills'])
})
