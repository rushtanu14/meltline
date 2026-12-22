import { expect, test, type Page } from '@playwright/test'
import forecasts from '../proof/out/forecasts.json' with { type: 'json' }

const { perth } = forecasts

// Keep every asset and calculation real. The venue's external services are unavailable.
test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\//, route => route.abort('internetdisconnected'))
})

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})

const peak = (page: Page) => page.locator('.kpi.peak .kpi-value')
const scenario = (page: Page) => page.getByRole('combobox', { name: 'Day to simulate' })
const apply = (page: Page) => page.getByRole('button', { name: /Apply Meltline/ })

async function loadOffline(page: Page) {
  await page.goto('./')
  await expect(page.locator('[data-offline-ready="true"]')).toBeVisible({ timeout: 15_000 })
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  await page.context().setOffline(true)
  const response = await page.reload()
  expect(response?.fromServiceWorker()).toBe(true)
}

test.describe('without offline cache', () => {
  test.use({ serviceWorkers: 'block' })

  test('a missing worker script falls back to a usable, correctly sized plan', async ({ page }) => {
    const worker = /\/assets\/worker-.*\.js$/
    await page.route(worker, route => route.abort())
    await Promise.all([
      page.waitForEvent('requestfailed', request => worker.test(request.url())),
      page.goto('./'),
    ])
    await apply(page).click()
    await expect(peak(page)).toHaveText('215 kW')
    await page.getByRole('slider', { name: /^Size/ }).press('Home')
    await expect(peak(page)).toHaveText('257 kW')
  })
})

test('the timer rebound and explanation survive switching to the hourly table', async ({ page }) => {
  await page.goto('./')
  await expect(peak(page)).toHaveText('282 kW')
  await page.getByRole('radio', { name: 'Naive timer' }).click()
  await expect(peak(page)).toHaveText('286 kW')
  const reason = page.getByRole('main').getByText(/Freezing at 9 PM/i)
  await expect(reason).toBeVisible()
  await page.getByRole('button', { name: 'View as table' }).click()
  await expect(page.getByRole('main').locator('tbody tr')).toHaveCount(24)
  await expect(reason).toBeVisible()
})

test('a rejected first melt preserves the optimized day and replay does not hide its result', async ({ page }) => {
  await page.goto('./')
  await apply(page).click()
  await expect(peak(page)).toHaveText('215 kW')
  await page.getByRole('button', { name: /Replay Meltline/ }).hover()
  const delta = page.locator('.kpi.delta .kpi-value')
  await expect(delta).toHaveText('−24%')
  // A visible absolute overlay can cover the result even if it ignores pointer events.
  await expect.poll(() => delta.evaluate(el => {
    const tip = document.querySelector('#act-tip')
    if (!tip || getComputedStyle(tip).opacity === '0') return true
    const a = el.getBoundingClientRect(), b = tip.getBoundingClientRect()
    return a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right
  })).toBe(true)
  await page.getByRole('button', { name: '9 PM, idle' }).press('m')
  await expect(page.locator('.story')).toContainText(/depleted|empty/i)
  await expect(peak(page)).toHaveText('215 kW')
  await expect(page.getByRole('radio', { name: 'Meltline', exact: true })).toBeChecked()
})

test('offline reload runs a real worker, keeps the latest tank size and resets the demo', async ({ page }) => {
  await loadOffline(page)
  await apply(page).click()
  await expect(peak(page)).toHaveText('215 kW')
  expect(page.workers().some(worker => /\/worker-.*\.js/.test(worker.url()))).toBe(true)
  const size = page.getByRole('slider', { name: /^Size/ })
  for (const key of ['End', 'Home', 'End', 'Home']) await size.press(key)
  await expect(size).toHaveValue('200')
  await expect(peak(page)).toHaveText('257 kW')
  await page.getByRole('button', { name: 'Reset demo' }).click()
  await expect(size).toHaveValue('800')
  await expect(scenario(page)).toHaveValue('heatwave')
  await expect(peak(page)).toHaveText('282 kW')
})

test('an offline switch to an unopened city retains real load data and per-hour results', async ({ page }) => {
  await loadOffline(page)
  const city = page.locator('#city')
  await city.getByRole('button', { name: 'Sacramento' }).scrollIntoViewIfNeeded()
  const results = city.locator('.kc-big')
  await expect(results).toContainText(/\d+\.\d+ MW/)
  const initial = await results.textContent()
  await city.getByRole('button', { name: 'Buenos Aires' }).click()
  await expect(results).not.toHaveText(initial!)
  await expect(results).toContainText(/\d+\.\d+ MW/)
  await expect(city.locator('.city-status.error')).toHaveCount(0)
  const picker = city.getByLabel('Select a building')
  await expect(picker).toBeVisible()
  expect(await picker.locator('option').count()).toBeGreaterThan(500)
  const weather = city.getByRole('radio', { name: /Saved forecast/i })
  await weather.click()
  await expect(weather).toBeChecked()
  await expect(city.locator('.wx-note')).toContainText(/Buenos Aires/i)
  await city.locator('summary').filter({ hasText: 'Hourly district load' }).click()
  await expect(city.locator('.hourly-district tbody tr')).toHaveCount(24)
  const hour = city.getByRole('slider', { name: 'Hour of the day' })
  await hour.press('Home')
  await expect(city.locator('.day-top')).toContainText('9 PM')
  await hour.press('ArrowRight')
  await expect(city.locator('.day-top')).toContainText('10 PM')
})

test('changing district assumptions and limiting storage update the result, then reset restores it', async ({ page }) => {
  await page.goto('./')
  const city = page.locator('#city')
  const peaks = city.locator('.kc-big')
  await city.getByRole('button', { name: 'Sacramento' }).scrollIntoViewIfNeeded()
  await expect(peaks).toBeVisible()
  const initial = await peaks.textContent()
  const times = await city.locator('.peak-times').innerText()
  const hours = times.match(/\d+\s*[AP]M/g) ?? []
  expect(new Set(hours).size).toBe(2)
  await city.getByLabel('Untyped buildings').selectOption('retail')
  await city.getByLabel('Estimated floors').selectOption('0.5')
  await city.getByLabel('Storage limit (MWh)').fill('10')
  await city.getByRole('button', { name: 'Recalculate district' }).click()
  const comparison = city.locator('.allocation-comparison')
  await expect(comparison).toContainText(/Largest first/i)
  await expect(comparison).toContainText(/Uncapped/i)
  await expect(peaks).not.toHaveText(initial!)
  await city.getByRole('button', { name: 'Reset estimates' }).click()
  await expect(peaks).toHaveText(initial!)
  await expect(city.getByLabel('Storage limit (MWh)')).toHaveValue('')
})

test.describe('phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('keyboard entry reaches the lab and arrows select the next goal', async ({ page }) => {
    await page.goto('./')
    await page.getByText('Open the building lab', { exact: true }).press('Enter')
    await expect(scenario(page)).toBeFocused()
    await page.keyboard.press('Tab')
    const first = page.getByRole('radio', { name: /Lower peak/ })
    await expect(first).toBeFocused()
    await first.press('ArrowRight')
    const next = page.getByRole('radio', { name: /Help the grid/ })
    await expect(next).toBeFocused()
    await expect(next).toBeChecked()
  })

  test('saved weather is dated, fits the viewport and refreshes after reconnection', async ({ page, context }) => {
    await page.clock.setFixedTime(new Date(perth.savedOn + 'T04:00:00Z'))
    await loadOffline(page)
    await scenario(page).selectOption('perth')
    const label = scenario(page).locator('option:checked')
    await expect(label).toHaveText(/saved/i)
    await expect(label).not.toHaveText(/tomorrow/i)
    await expect(page.getByRole('radio', { name: /Cut carbon/ })).toBeDisabled()
    await expect(page.getByText(/No grid carbon data for this city/i)).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    // Supply a valid dated response only after the saved state has been exercised.
    await context.route('https://api.open-meteo.com/**', route => route.fulfill({ json: perth.raw }))
    await context.setOffline(false)
    await expect(label).toHaveText(/tomorrow.*perth/i)
    await expect(page.locator('.day-note')).toContainText(/tomorrow.*perth/i)
    await expect(page.getByRole('main')).not.toContainText(/showing.*saved/i)
  })
})

test('offline evidence compares both studies and fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await loadOffline(page)
  await page.getByText('How it works', { exact: true }).click()
  await page.getByRole('link', { name: 'Explore the validation results' }).click()
  const section = page.locator('#evidence')
  await expect(section).toBeInViewport()
  await section.getByLabel('Window ending').selectOption('2018-06-09')
  await expect(section).toContainText('Both models tied')
  await section.getByLabel('Experiment').selectOption('meter')
  await expect(section).toContainText('62.1 kW')
  await section.getByLabel('Window starting').selectOption({ label: '2017-07-14' })
  await expect(section).toContainText('lost to the timer by 26.1 kW')
  await section.getByText('Meter and forecast sources').click()
  await expect(section.getByRole('link', { name: 'CC BY-SA 4.0' })).toBeVisible()
  await expect(section).toContainText('measured chilled water')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
