import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

/** A one-page text PDF with made-up content ("Jane Example"); no real person. */
const SAMPLE_RESUME = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sample-resume.pdf',
)

const HEADLINE = 'Get your resume past the software and in front of a person.'

/** Clicks an upload button and answers the browser's file picker with `files`. */
async function chooseFile(
  page: Page,
  button: ReturnType<Page['getByRole']>,
  files: Parameters<import('@playwright/test').FileChooser['setFiles']>[0],
) {
  const chooser = page.waitForEvent('filechooser')
  await button.click()
  await (await chooser).setFiles(files)
}

const viewports = [
  { name: 'mobile', width: 360, height: 640 },
  { name: 'desktop', width: 1280, height: 800 },
]

for (const { name, width, height } of viewports) {
  test.describe(`resume upload against the real API on ${name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
    })

    test('checks the sample resume and shows a report of findings', async ({ page }) => {
      const hero = page.getByRole('region', { name: HEADLINE })
      const checkResponse = page.waitForResponse('**/api/cv/sections')

      await chooseFile(page, hero.getByRole('button', { name: 'Upload your resume' }), SAMPLE_RESUME)

      expect((await checkResponse).status()).toBe(200)
      const report = hero.getByRole('region', { name: 'Your report sample-resume.pdf' })
      await expect(report).toBeVisible()
      await expect(report.getByText('2 findings:')).toBeVisible()

      // The sample has Experience and Skills, but no Education or Summary.
      const findings = report.getByRole('listitem').filter({ hasText: /No .* section/ })
      await expect(findings).toHaveCount(2)
      await expect(findings.nth(0)).toContainText('WarningNo Education section')
      await expect(findings.nth(1)).toContainText('SuggestionNo Summary section')

      await expect(report.getByText('Experience', { exact: true })).toBeVisible()
      await expect(report.getByText('Skills', { exact: true })).toBeVisible()

      // The report fits the screen: no sideways scrolling.
      const overflow = await page.evaluate(
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      )
      expect(overflow).toBe(0)
    })

    test('explains a file that is not a PDF', async ({ page }) => {
      const hero = page.getByRole('region', { name: HEADLINE })
      await chooseFile(page, hero.getByRole('button', { name: 'Upload your resume' }), {
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('just some notes, not a resume'),
      })

      await expect(hero.getByRole('alert')).toContainText(
        "That file isn't a PDF. Export your resume as a PDF and try again.",
      )
    })
  })
}

test('uploading from the navbar brings the result into view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.getByRole('heading', { name: 'How it works' }).scrollIntoViewIfNeeded()

  await chooseFile(
    page,
    page.getByRole('banner').getByRole('button', { name: 'Upload your resume' }),
    SAMPLE_RESUME,
  )

  await expect(page.getByRole('region', { name: 'Your report sample-resume.pdf' })).toBeInViewport()
})
