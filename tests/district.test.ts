import { expect, test } from 'vitest'
import { KINDS, PROFILES, REPLAY, fromHourly, kindDay, parseBuildings, planKinds, ringArea, scanDistrict, tips, typeOf, colorOf, type Weather } from '../src/district'
import { optimize } from '../src/engine'
import { savedForecast, weatherRows } from '../src/live'
import profiles from '../proof/out/types.json'
import sacramento from '../proof/out/cities/sacramento.json'

test('OpenStreetMap tags map to building types, specific tags first', () => {
  expect(typeOf({ building: 'yes', amenity: 'restaurant' })).toEqual({ use: 'restaurant', guessed: false })
  expect(typeOf({ building: 'apartments', shop: 'bakery' })).toEqual({ use: 'retail', guessed: false })
  expect(typeOf({ building: 'house' }).use).toBe('home')
  expect(typeOf({ building: 'warehouse' }).use).toBe('other')
  expect(typeOf({ building: 'yes' })).toEqual({ use: 'office', guessed: true })
})

test('a 100 m square is about 10,000 m²', () => {
  const d = 100 / 111320, lat = 38.58, k = 1 / Math.cos((lat * Math.PI) / 180)
  const sq: [number, number][] = [[0, lat], [d * k, lat], [d * k, lat + 100 / 110574], [0, lat + 100 / 110574], [0, lat]]
  expect(ringArea(sq)).toBeGreaterThan(9900); expect(ringArea(sq)).toBeLessThan(10100)
})

test('the browser forward pass matches the Python one on the rounded weights', () => {
  for (const k of KINDS) for (const p of (profiles.classes as Record<string, { parity: { x: number[]; w: number }[] }>)[k].parity) {
    const w: Weather = { ...REPLAY, clock: [0], tempC: [p.x[0]], wetBulbC: [p.x[4]], weekend: [p.x[10] === 1], rows: [p.x] }
    expect(kindDay(k, w).coolKw[0]).toBeCloseTo(Math.min(PROFILES[k].maxW, Math.max(0, p.w)), 2)
  }
})

test('plans scale with floor area, so one plan per type covers every building', () => {
  const day = kindDay('office', REPLAY), x3 = { ...day, coolKw: day.coolKw.map((v) => v * 3), otherKw: day.otherKw.map((v) => v * 3) }
  const tank = { capKwh: 100, thickMm: 20, mat: 'bio5' as const }
  const a = optimize(day, tank, PROFILES.office.maxW, 'peak', 24), b = optimize(x3, { ...tank, capKwh: 300 }, PROFILES.office.maxW * 3, 'peak', 24)
  expect(b.peakKw).toBeCloseTo(a.peakKw * 3, 6)
})

test('the record-heat replay plans every type quickly and colors the Sacramento snapshot', () => {
  const t0 = performance.now(), plans = planKinds(KINDS, REPLAY), ms = performance.now() - t0
  expect(ms).toBeLessThan(2000)
  for (const k of KINDS) expect(plans[k]!.plan.peakKw).toBeLessThan(plans[k]!.base.peakKw)
  const s = scanDistrict(parseBuildings(sacramento.elements), plans, REPLAY)
  expect(s.modeled).toBeGreaterThan(100); expect(s.planPeak).toBeLessThan(s.basePeak)
  expect(colorOf(s.buildings.find((b) => b.kind)!, s, 'plan', 3)).toMatch(/^#[0-9A-F]{6}$/i)
  expect(tips(s)[0].tone).toBe('do')
})

test('a mild December day in Sacramento says to skip charging', () => {
  const f = savedForecast('sacramento'), w = fromHourly(weatherRows(f.raw, f.savedOn), 'Sacramento', 'saved', f.savedOn)
  const s = scanDistrict(parseBuildings(sacramento.elements), planKinds(KINDS, w), w)
  expect(tips(s)[0]).toMatchObject({ tone: 'warn', title: 'Skip charging tonight' })
})
