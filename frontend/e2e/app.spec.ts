import { expect, test } from '@playwright/test'

const HEADLINE = 'Get your resume past the software and in front of a person.'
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
      const cta = hero.getByRole('button', { name: 'Upload your resume' })
      await expect(cta).toBeVisible()
      await expect(cta).toBeInViewport()
    })

    test('hero upload button is at least 44px tall and comes right after the navbar in tab order', async ({ page }) => {
      const cta = page
        .getByRole('region', { name: HEADLINE })
        .getByRole('button', { name: 'Upload your resume' })
      const box = await cta.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      // Navbar first: logo, section links (desktop only), upload button, menu button (mobile only).
      const navStops = name === 'desktop' ? 5 : 3
      for (let i = 0; i <= navStops; i++) await page.keyboard.press('Tab')
      await expect(cta).toBeFocused()
    })

    test('navbar and its upload button stay visible while scrolling down and back up', async ({ page }) => {
      const header = page.getByRole('banner')
      const navUpload = header.getByRole('button', { name: 'Upload your resume' })
      await expect(navUpload).toBeVisible()
      const box = await navUpload.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)

      for (const heading of ['How it works', 'Our principles', 'Two ways to get noticed']) {
        await page.getByRole('heading', { name: heading }).scrollIntoViewIfNeeded()
        await expect(header).toBeInViewport()
        await expect(navUpload).toBeVisible()
      }
      await page.evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`)
      await expect(navUpload).toBeVisible()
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

    test('ends with another upload button', async ({ page }) => {
      await expect(page.getByRole('button', { name: 'Upload your resume' })).toHaveCount(3)
      const closingCta = page
        .getByRole('region', { name: CLOSING })
        .getByRole('button', { name: 'Upload your resume' })
      await closingCta.scrollIntoViewIfNeeded()
      await expect(closingCta).toBeVisible()
      const box = await closingCta.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
    })

    test('has no horizontal scrolling with the menu open or closed', async ({ page }) => {
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width)
      const menuButton = page.getByRole('button', { name: 'Menu' })
      if (await menuButton.isVisible()) {
        await menuButton.click()
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width)
      }
    })

    test('has no horizontal scrolling after scrolling down', async ({ page }) => {
      await page.getByRole('heading', { name: 'Our principles' }).scrollIntoViewIfNeeded()
      const scrollWidth = await page.evaluate('document.documentElement.scrollWidth')
      expect(scrollWidth).toBeLessThanOrEqual(width)
    })
  })
}

test.describe('navbar on desktop', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
  })

  test('shows section links and jumps to a section', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link')).toHaveText(['Features', 'How it works', 'Principles'])
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden()

    await nav.getByRole('link', { name: 'How it works' }).click()
    await expect(page).toHaveURL(/#how-it-works$/)
    await expect(page.getByRole('heading', { name: 'How it works' })).toBeInViewport()
  })
})

test.describe('navbar on mobile', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto('/')
  })

  test('folds the links into a menu that opens, navigates and closes', async ({ page }) => {
    const menuButton = page.getByRole('button', { name: 'Menu' })
    await expect(menuButton).toBeVisible()
    await expect(page.getByRole('link', { name: 'Principles' })).toBeHidden()

    await menuButton.click()
    await expect(menuButton).toHaveAttribute('aria-expanded', 'true')
    const link = page.getByRole('link', { name: 'Principles' })
    await expect(link).toBeVisible()
    const box = await link.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(44)

    await link.click()
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('heading', { name: 'Our principles' })).toBeInViewport()
  })

  test('closes the menu with Escape', async ({ page }) => {
    const menuButton = page.getByRole('button', { name: 'Menu' })
    await menuButton.click()
    await page.keyboard.press('Escape')
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  })
})

test.describe('example report on desktop', () => {
  test('replays from before to after when hovered', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    const report = page.getByRole('figure', { name: 'Example report' })
    await expect(report.getByText('91/100')).toBeVisible({ timeout: 5000 })
    await expect(report.getByText('Fixed', { exact: true })).toHaveCount(3)

    await page.mouse.move(0, 0)
    await report.hover()
    await expect(report.getByText('Your resume today')).toBeVisible()
    await expect(report.getByText('54/100')).toBeVisible()
    await expect(report.getByText('Fixed', { exact: true })).toHaveCount(0)

    await expect(report.getByText('91/100')).toBeVisible({ timeout: 5000 })
    await expect(report.getByText('With Kleos')).toBeVisible()
  })
})
