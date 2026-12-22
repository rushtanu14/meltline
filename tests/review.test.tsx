// Regression cases from review of 73cb527, including the passing school control.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../src/App'
import CityScan from '../src/CityScan'
import { fromHourly, KINDS, parseBuildings, planKinds, scanDistrict, tips, type OsmElement } from '../src/district'
import { savedForecast, weatherRows } from '../src/live'
import { MATERIALS, ASSUMED, optimize, type Day, type Goal, type Tank } from '../src/engine'
import days from '../proof/out/days.json'
import model from '../proof/out/model.json'
import { readFileSync } from 'node:fs'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const clickRadio = (name: string) => fireEvent.click(screen.getByRole('radio', { name }))
const peak = () => document.querySelector('.kpi.peak .kpi-value')?.textContent

test('control: timer raises the simulated school peak and the optimizer lowers it', async () => {
  render(<App />)
  expect(peak()).toBe('282 kW')
  clickRadio('Naive timer')
  await waitFor(() => expect(peak()).toBe('286 kW'))
  clickRadio('Meltline')
  await waitFor(() => expect(peak()).toBe('215 kW'))
})

test('a rejected melt on the empty first hour preserves the rest of the optimized plan', async () => {
  render(<App />)
  clickRadio('Meltline')
  await waitFor(() => expect(peak()).toBe('215 kW'))
  fireEvent.keyDown(screen.getByRole('button', { name: '9 PM, idle' }), { key: 'm' })
  // The SVG label uses the current series directly. The numerical tile is still animating.
  const chart = screen.getByRole('img', { name: /Building power by hour/ })
  expect(chart.getAttribute('aria-label')).toContain('peaks at 215 kW')
})

test('a pending 200 kWh request cannot preview the previous 800 kWh result', async () => {
  // Reply to the initial request only. No network or artificial sleep is needed.
  class DelayedWorker {
    onmessage?: (reply: MessageEvent) => void
    terminate = vi.fn()
    postMessage({ id, day, tank, maxKw, goals }: { id: number, day: Day, tank: Tank, maxKw: number, goals: Goal[] }) {
      if (tank.capKwh !== 800) return
      const plans = Object.fromEntries(goals.map(g => [g, optimize(day, tank, maxKw, g)]))
      this.onmessage?.(new MessageEvent('message', { data: { id, plans } }))
    }
  }
  vi.stubGlobal('Worker', DelayedWorker)
  render(<App />)
  const preview = () => document.querySelector('#act-tip')?.textContent
  await waitFor(() => expect(preview()).toContain('215 kW'))
  const size = screen.getByRole('slider', { name: /Size/ }) as HTMLInputElement
  fireEvent.change(size, { target: { value: '200' } })
  expect(size.value).toBe('200')
  expect(preview() ?? '').not.toContain('215 kW')
})

test('table users get the reason for the timer rebound', () => {
  render(<App />)
  clickRadio('Naive timer')
  fireEvent.click(screen.getByRole('button', { name: 'View as table' }))
  expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(24)
  expect(document.querySelector('main')?.textContent).toMatch(/(?:freez|charg)\w* at 9 PM/i)
})

test('an older geocoder reply cannot replace results for the latest query', async () => {
  const deferred = () => {
    let resolve!: (reply: Response) => void
    const promise = new Promise<Response>(done => { resolve = done })
    return { promise, resolve }
  }
  const first = deferred()
  const second = deferred()
  const request = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
  vi.stubGlobal('fetch', request)
  render(<CityScan />)
  const input = screen.getByLabelText('Search a city')
  const search = (name: string) => {
    fireEvent.change(input, { target: { value: name } })
    fireEvent.submit(screen.getByRole('search'))
  }
  const response = (name: string) => Response.json({ results: [{ name, latitude: 1, longitude: 1 }] })
  search('Oslo')
  search('Tokyo')
  await act(async () => second.resolve(response('Tokyo')))
  expect(document.querySelector('.found b')?.textContent).toBe('Tokyo')
  await act(async () => first.resolve(response('Oslo')))
  expect(document.querySelector('.found b')?.textContent).toBe('Tokyo')
})

test('a cold hour cannot crash district planning', () => {
  const { raw, savedOn } = savedForecast('sacramento')
  const time = raw.hourly.time.indexOf(savedOn + 'T21:00')
  expect(time).toBeGreaterThanOrEqual(72)
  const cold = { ...raw, hourly: { ...raw.hourly,
    temperature_2m: raw.hourly.temperature_2m.map((t, i) => i === time + 11 ? -11 : t),
  } }
  const w = fromHourly(weatherRows(cold, savedOn), 'Cold boundary', 'saved', savedOn)
  expect(w.tempC[10]).toBe(-11)
  expect(() => planKinds(['office'], w)).not.toThrow()
})

test('energy advice follows total electricity over the entire day', () => {
  const { raw, savedOn } = savedForecast('buenos-aires')
  const w = fromHourly(weatherRows(raw, savedOn), 'Buenos Aires', 'saved', savedOn)
  const buenosAires: { elements: OsmElement[] } = JSON.parse(readFileSync('proof/out/cities/buenos-aires.json', 'utf8'))
  const district = scanDistrict(parseBuildings(buenosAires.elements), planKinds(KINDS, w), w)
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
  const extra = sum(district.planKw) - sum(district.baseKw)
  expect(extra).toBeGreaterThan(0)
  expect(tips(district).map(t => t.body).join(' '), 'Extra kWh: ' + extra).not.toContain('shifting saves energy')
})

test('the first charging step respects the integrated conduction limit', () => {
  const tank = { capKwh: 800, thickMm: 60, mat: 'wax6' as const }
  const first = optimize(days[0] as Day, tank, model.maxKw).frozen[1]
  const material = MATERIALS[tank.mat]
  const half = tank.thickMm / 2000
  // Integrate dx/dt = A / (R + Bx) for one hour from an empty tank.
  const A = 3.6 * ASSUMED.chargeDt / (material.latent * material.rho * half)
  const R = 1 / ASSUMED.film
  const B = half / material.kSolid
  const limit = Math.min(1, (Math.sqrt(R * R + 2 * B * A) - R) / B)
  expect(first).toBeLessThanOrEqual(limit + 1e-6)
})
