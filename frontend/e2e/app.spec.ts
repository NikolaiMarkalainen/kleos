import { expect, test } from '@playwright/test'

const HEADLINE = 'Get your CV past the software and in front of a person.'
const CLOSING = 'Your next application deserves a second look.'

const viewports = [
  { name: 'mobile', width: 360, height: 640 },
  { name: 'desktop', width: 1280, height: 800 },
]

for (const { name, width, height } of viewports) {
  test.describe(`landing screen on ${name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
    })

    test('shows the headline and hero upload button above the fold', async ({ page }) => {
      const hero = page.getByRole('region', { name: HEADLINE })
      await expect(page.getByRole('heading', { level: 1, name: HEADLINE })).toBeVisible()
      const cta = hero.getByRole('button', { name: 'Upload your CV' })
      await expect(cta).toBeVisible()
      await expect(cta).toBeInViewport()
    })

    test('hero upload button is at least 44px tall and first in tab order', async ({ page }) => {
      const cta = page
        .getByRole('region', { name: HEADLINE })
        .getByRole('button', { name: 'Upload your CV' })
      const box = await cta.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      await page.keyboard.press('Tab')
      await expect(cta).toBeFocused()
    })

    test('shows every section in order', async ({ page }) => {
      const headings = await page.getByRole('heading', { level: 2 }).allTextContents()
      expect(headings).toEqual([
        'Why good candidates get filtered out',
        'Two ways to get noticed',
        'How it works',
        'Our principles',
        CLOSING,
      ])
    })

    test('ends with a second upload button', async ({ page }) => {
      await expect(page.getByRole('button', { name: 'Upload your CV' })).toHaveCount(2)
      const closingCta = page
        .getByRole('region', { name: CLOSING })
        .getByRole('button', { name: 'Upload your CV' })
      await closingCta.scrollIntoViewIfNeeded()
      await expect(closingCta).toBeVisible()
      const box = await closingCta.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
    })

    test('has no horizontal scrolling', async ({ page }) => {
      const scrollWidth = await page.evaluate('document.documentElement.scrollWidth')
      expect(scrollWidth).toBeLessThanOrEqual(width)
    })
  })
}
