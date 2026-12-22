// Both the preflight and the recording run this sequence against the actual app.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { SCENES } from './script.mjs'

export async function walkthrough(page, { lengths, gallery = new Map() } = {}) {
  const film = !!lengths
  const wait = seconds => film ? delay(seconds * 1000) : Promise.resolve()
  const start = Date.now()
  const elapsed = () => (Date.now() - start) / 1000
  const cues = []
  const byName = (role, name) => page.getByRole(role, { name, exact: true })
  const peak = value => page.waitForFunction(v =>
    document.querySelector('.kpi.peak .kpi-value')?.textContent.trim() === v + ' kW', value)
  const show = async (targets, zoom = 1.25, highlight = targets) => {
    for (const selector of [targets, highlight].flat().filter(Boolean)) {
      await page.locator(selector).waitFor({ state: 'visible' })
    }
    if (film) await page.evaluate(([targets, zoom, highlight]) => {
      window.recCam(targets, zoom, 1.3)
      window.recSpot(highlight)
    }, [targets, zoom, highlight])
  }
  async function click(target) {
    if (!film) return target.click()
    await target.evaluate(el => {
      const box = el.getBoundingClientRect()
      Object.assign(document.getElementById('rec-cursor').style, {
        opacity: '1', transition: 'transform .45s ease, opacity .15s',
        transform: 'translate(' + (box.left + box.width / 2) + 'px,' + (box.top + box.height / 2) + 'px)',
      })
    })
    await wait(.48)
    await target.evaluate(el => {
      const cursor = document.getElementById('rec-cursor')
      const ring = document.createElement('div')
      const box = cursor.getBoundingClientRect()
      ring.className = 'rec-ripple'
      Object.assign(ring.style, { left: box.x + 12 + 'px', top: box.y + 12 + 'px' })
      cursor.after(ring)
      setTimeout(() => { ring.remove(); cursor.style.opacity = '0' }, 450)
      el.click()
    })
  }
  async function photo(name, at) {
    if (film) return
    await page.locator(at).evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.activeElement?.blur())
    await delay(350)
    gallery.set(name, await page.screenshot({ type: 'jpeg', quality: 95, animations: 'disabled' }))
  }
  async function hour(slider, n) {
    await slider.evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
    assert.equal(await slider.inputValue(), String(n))
  }
  async function selectGoal(name) {
    await show(['.goals', '.kpis'], 1.15, '.goals')
    await wait(1.45)
    await click(byName('radio', name))
  }
  const range = page.locator('#city').getByRole('slider', { name: 'Hour of the day', exact: true })
  const evidence = page.locator('#evidence')
  const experiment = evidence.getByRole('combobox', { name: 'Experiment' })
  const windowStart = evidence.getByLabel('Window starting')
  const actions = {
    problem: [
      async () => {
        if (film) await page.evaluate(() => document.getElementById('rec-open').classList.add('go', 'more'))
        await peak(282)
      },
      async () => {
        if (film) await page.evaluate(() => { document.getElementById('rec-open').style.opacity = '0' })
        await photo('1-hero', '#top')
      },
      async () => {
        await show('.hero-grid', 1.15, '.artifact')
        await wait(1.4)
        await click(byName('radio', 'Uncontrolled'))
        await wait(.9)
        await click(byName('radio', 'Meltline plan'))
      },
    ],
    forecast: [
      async () => {
        if (film) await page.evaluate(() => { window.recCam(null, 1, .3); window.recSpot(null) })
        await wait(.4)
        await click(byName('button', 'Open the building lab'))
        await wait(1.2)
        assert.equal(await byName('combobox', 'Day to simulate').inputValue(), 'heatwave')
        await show('.chart')
      },
      async () => { await show(['.chart', '.kpis'], 1, ['.chart', '.kpi.peak']); await peak(282) },
      () => show(['.tank', '.settings'], 1.25, '.tank'),
    ],
    timer: [
      async () => {
        await show('.plan', 1.2, '.presets')
        await wait(1.5)
        await click(byName('radio', 'Naive timer'))
        await peak(286)
        await photo('2-naive-timer', '#simulator')
      },
      () => show('.chart', 1.2, '.callout'),
      () => show('.kpis', 1.8),
    ],
    plan: [
      async () => {
        await show('.plan', 1.2, '.presets')
        await wait(1.4)
        await click(byName('radio', 'Meltline'))
        await peak(215)
      },
      () => show(['.chart', '.plan'], 1.05),
      async () => {
        await show('.work', 1, null)
        const pause = page.locator('.plan').getByRole('button', { name: 'Pause', exact: true })
        if (await pause.count()) await pause.evaluate(el => el.click())
        for (const n of [6, 8, 11, 13, 15, 17, 19, 21]) {
          await hour(page.locator('.scrub input'), n)
          if (n === 13) await photo('3-meltline-plan', '#simulator')
          await wait(.69)
        }
      },
      async () => { await show('.kpis', 1.8); await peak(215) },
    ],
    goals: [
      () => selectGoal('Help the grid'),
      async () => {
        await page.waitForFunction(() => document.querySelector('.kpi.delta .kpi-value')?.textContent.includes('−44%'))
        await show(['.chart', '.kpis'], 1, '.chart')
        await photo('4-help-the-grid', '#simulator')
      },
      async () => { await show('.kpis', 1.8); await peak(282) },
    ],
    physics: [
      async () => { await selectGoal('Lower peak'); await peak(215); await show('.settings', 1.6) },
      async () => {
        await click(byName('checkbox', 'Forecast was 2 °C too low'))
        await peak(235)
        await show(['.chart', '.kpis'], 1, '.kpis')
        await photo('5-forecast-error', '#simulator')
      },
      () => show('.scene', 1.45),
    ],
    city: [
      async () => {
        await show('.city-stage', 1, null)
        if (!film) await page.locator('.city-stage').scrollIntoViewIfNeeded()
        await page.locator('.kpi-card').waitFor()
        assert.equal(await byName('radio', 'Record heat').getAttribute('aria-checked'), 'true')
        await page.locator('.maplibregl-canvas[aria-label*="buildings"], .district-flat svg').waitFor()
        await hour(range, 9)
        await delay(900)
      },
      async () => {
        for (const n of [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]) {
          await hour(range, n)
          await wait(.38)
        }
        await photo('6-district', '.city-stage')
      },
      () => show('.kpi-card', 1.6),
      async () => {
        await show('.district-options', 1.15)
        await wait(1.5)
        const floors = page.getByLabel('Estimated floors')
        await floors.selectOption('1.5')
        await page.getByLabel('Storage limit (MWh)').fill('100')
        await click(byName('button', 'Recalculate district'))
        await page.locator('.allocation-comparison').waitFor()
        await show('.district-options', 1.15)
        await photo('7-assumptions', '.district-options')
      },
    ],
    evidence: [
      async () => {
        await experiment.selectOption('school')
        assert.equal(await evidence.getByLabel('Window ending').inputValue(), '2018-07-13')
        await evidence.getByText(/temperature model did better by 11.6 kW/i).waitFor()
        await show(['.evidence-heading', '.evidence-grid'], 1.2, null)
      },
      async () => {
        await experiment.selectOption('meter')
        await evidence.getByText(/7.4% median chiller peak cut/).waitFor()
        assert.match(await windowStart.inputValue(), /^2017-07-26/)
        await show(['.evidence-heading', '.evidence-grid'], 1.25, null)
      },
      async () => {
        await evidence.getByText(/largest gap to hindsight.*62\.1 kW/i).waitFor()
        await show('.evidence-grid', 1.35, '.peak-comparison')
      },
      async () => {
        await windowStart.selectOption({ label: '2017-07-14' })
        await evidence.getByText(/lost to the timer by 26.1 kW/).waitFor()
        await show('.evidence-grid', 1.35, null)
      },
    ],
    end: [
      async () => {
        if (film) await page.evaluate(() => {
          window.recSpot(null)
          document.getElementById('rec-end').classList.add('on')
        })
      },
      async () => {},
    ],
  }

  for (const [i, [id, chapter, lines]] of SCENES.entries()) {
    assert.equal(actions[id]?.length, lines.length, 'Missing scene action for ' + id)
    console.log(film ? 'Camera' : 'Preflight', chapter)
    if (film) await page.evaluate(([id, chapter, i, count]) => {
      const num = String(i + 1).padStart(2, '0')
      document.getElementById('rec-chap').textContent = num + ' / ' + count + '  ·  ' + chapter
      document.getElementById('rec-prog').style.width = ((i + 1) / count * 100) + '%'
      document.querySelector('.rec-credit').textContent = id === 'city' ? '© OpenStreetMap contributors · OpenFreeMap' : ''
      if (id === 'problem' || id === 'end') return
      const card = document.getElementById('rec-card')
      card.querySelector('.n').textContent = num
      card.querySelector('b').textContent = chapter
      card.classList.add('on')
      setTimeout(() => card.classList.remove('on'), 1450)
    }, [id, chapter, i, SCENES.length])
    for (const [k, [text]] of lines.entries()) {
      const cue = id + '-' + k
      if (film) {
        await page.evaluate(() => { document.getElementById('rec-cap').style.opacity = '0' })
        await wait(.18)
        await page.evaluate(text => {
          const cap = document.getElementById('rec-cap')
          cap.textContent = text
          cap.style.opacity = '1'
        }, text)
      }
      const t = elapsed()
      cues.push({ id: cue, t, text })
      await actions[id][k]()
      if (film) await wait(Math.max(0, t + lengths[cue] + .35 - elapsed()))
    }
    await wait(id === 'end' ? 1.55 : .42)
  }
  if (!film) {
    for (const [value, name] of [['school', '8-school-validation'], ['meter', '9-cooling-meter']]) {
      await experiment.selectOption(value)
      await evidence.locator('.peak-comparison').waitFor()
      await page.mouse.move(0, 0)
      await experiment.blur()
      await evidence.scrollIntoViewIfNeeded()
      gallery.set(name, await evidence.screenshot({ type: 'jpeg', quality: 95, animations: 'disabled' }))
    }
  }
  return { cues, end: elapsed(), start: start / 1000 }
}
