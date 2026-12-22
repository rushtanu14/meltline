import { test, expect } from '@playwright/test'
import { readdirSync, statSync } from 'node:fs'

test('every production script, including worker assets, fits the 500 kB budget', () => {
  const sizes = readdirSync('dist/assets').filter(name => /\.m?js$/.test(name))
    .map(name => ({ name, bytes: statSync('dist/assets/' + name).size }))
  expect(sizes.length).toBeGreaterThan(0)
  expect(sizes.filter(file => file.bytes > 500_000)).toEqual([])
})

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } })

test('the lab defers city data and the real map worker renders building geometry', async ({ page }) => {
  const failures: string[] = []
  const scripts: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('request', request => {
    if (request.resourceType() === 'script') scripts.push(request.url())
  })
  // Supply an empty basemap. Only the app's GeoJSON can produce a hover target.
  await page.route('https://tiles.openfreemap.org/styles/dark', route =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] }, headers: { 'access-control-allow-origin': '*' } }))
  await page.goto('./')
  await expect(page.locator('.kpi.peak .kpi-value')).toHaveText('282 kW')
  await expect(page.locator('[data-offline-ready="true"]')).toBeVisible({ timeout: 15000 })
  const saved = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(key => key.startsWith('meltline:'))!)
    return (await cache.keys()).map(request => request.url)
  })
  expect(saved.some(url => url.includes('buenos-aires-'))).toBe(true)
  expect(saved.filter(url => url.includes('maplibre'))).toEqual([])
  expect(scripts.some(url => /sacramento-|buenos-aires-|maplibre/.test(url))).toBe(false)
  await page.locator('#city').scrollIntoViewIfNeeded()
  const canvas = page.locator('.maplibregl-canvas')
  await expect(canvas).toHaveAttribute('aria-label', /175 buildings/, { timeout: 12000 })
  await expect.poll(async () => {
    const box = await canvas.boundingBox()
    if (!box) return false
    for (const x of [.5, .4, .6, .3, .7]) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height / 2)
      if (await page.locator('.map-tip').isVisible()) return true
    }
    return false
  }, { timeout: 12000 }).toBe(true)
  expect(failures).toEqual([])
})
