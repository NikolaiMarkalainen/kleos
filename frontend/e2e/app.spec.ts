import { expect, test } from '@playwright/test'

const viewports = [
  { name: 'mobile', width: 360, height: 640 },
  { name: 'desktop', width: 1280, height: 800 },
]

for (const { name, width, height } of viewports) {
  test(`home page shows the app title on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(
      page.getByRole('heading', { name: 'CV Adjuster' }),
    ).toBeVisible()
    const box = await page.getByRole('main').boundingBox()
    expect(box?.width).toBeLessThanOrEqual(width)
  })
}
