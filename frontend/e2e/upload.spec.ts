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

    test('reads the sample PDF and shows the text the server found', async ({ page }) => {
      const hero = page.getByRole('region', { name: HEADLINE })
      const parseResponse = page.waitForResponse('**/api/pdf/parse')

      await chooseFile(page, hero.getByRole('button', { name: 'Upload your resume' }), SAMPLE_RESUME)

      expect((await parseResponse).status()).toBe(200)
      await expect(hero.getByText('Read 1 page from sample-resume.pdf.')).toBeVisible()

      await hero.getByText('Show the text we found').click()
      const page1 = hero.getByRole('region', { name: 'Page 1' })
      await expect(page1).toContainText('Jane Example')
      await expect(page1).toContainText('Software Engineer, Example Corp, Jan 2022 - Mar 2024')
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

  await expect(page.getByText('Read 1 page from sample-resume.pdf.')).toBeInViewport()
})
