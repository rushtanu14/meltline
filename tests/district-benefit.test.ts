import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { PROFILES, REPLAY, colorOf, fromHourly, kindDay, loadAt, parseBuildings, planKinds, scanDistrict, tips, type Building, type OsmElement } from '../src/district'
import { savedForecast, weatherRows, type City } from '../src/live'
import { allocate, type Candidate } from '../src/allocation'
import { createPlanner, DEFAULT_OPTIONS, estimate } from '../src/districtPlanner'

function buildingsIn(city: City): Building[] {
  const raw: { elements: OsmElement[] } = JSON.parse(readFileSync('proof/out/cities/' + city + '.json', 'utf8'))
  return parseBuildings(raw.elements)
}
const sum = (values: number[]) => values.reduce((s, n) => s + n, 0)

test('the replay and other load profiles share standard hours while the timeline stays local', () => {
  const school = kindDay('school', REPLAY)
  expect(school.clock[0]).toBe(21)
  expect(school.otherKw).toEqual(REPLAY.clock.map((c, i) =>
    (REPLAY.rows[i][10] ? PROFILES.school.otherWeekend : PROFILES.school.otherWeekday)[(c + 23) % 24]))
})

test('each peak is labeled at its own hour', () => {
  const scan = createPlanner()({ buildings: buildingsIn('sacramento'), weather: REPLAY, options: DEFAULT_OPTIONS })
  expect(scan.weather.clock[scan.baseKw.indexOf(Math.max(...scan.baseKw))]).toBe(scan.peakClock)
  expect(scan.weather.clock[scan.planKw.indexOf(Math.max(...scan.planKw))]).toBe(scan.planPeakClock)
  expect(scan.peakClock).not.toBe(scan.planPeakClock)
  expect(scan.planKw[scan.weather.clock.indexOf(scan.peakClock)]).toBeLessThan(scan.planPeak)
})

test.each(['buenos-aires', 'singapore', 'perth', 'sacramento', 'phoenix'] as const)('advice and daily energy totals are consistent for %s', city => {
  const { raw, savedOn } = savedForecast(city)
  const weather = fromHourly(weatherRows(raw, savedOn), city, 'saved', savedOn)
  const result = createPlanner()({ buildings: buildingsIn(city), weather, options: DEFAULT_OPTIONS })
  const delta = sum(result.planKw) - sum(result.baseKw)
  expect(result.planKwh - result.baseKwh).toBeCloseTo(delta, 5)
  const advice = tips(result).map(t => t.title).join(' ')
  if (Math.abs(delta) >= 0.5) expect(advice).toContain(delta > 0 ? 'more electricity' : 'less electricity')
  if (result.basePeak === result.planPeak && result.tankKwh > 0) expect(advice).toContain('District peak unchanged')
})

test('unsupported weather produces no type plans and a recoverable planning error', () => {
  const weather = { ...REPLAY, tempC: REPLAY.tempC.map((t, h) => h === 5 ? -11 : t) }
  expect(planKinds(['office'], weather)).toEqual({})
  const run = createPlanner(), buildings = buildingsIn('sacramento').filter(b => b.use === 'office')
  expect(() => run({ buildings, weather, options: DEFAULT_OPTIONS })).toThrow(RangeError)
  expect(run({ buildings, weather: REPLAY, options: DEFAULT_OPTIONS }).modeled).toBeGreaterThan(0)
})

test('type and floor assumptions affect only unknown values, then reset cleanly', () => {
  const buildings = buildingsIn('sacramento')
  const opts = { assumedType: 'retail' as const, floorFactor: 0.5, budgetKwh: null }
  const changed = estimate(buildings, opts)
  expect(changed.some((b, i) => b.use !== buildings[i].use)).toBe(true)
  expect(changed.some((b, i) => b.floorM2 !== buildings[i].floorM2)).toBe(true)
  changed.forEach((b, i) => {
    expect(b.use).toBe(b.guessed ? 'retail' : buildings[i].use)
    if (!b.levelsGuessed) expect(b.levels).toBe(buildings[i].levels)
    expect(b.floorM2).toBeCloseTo(b.footM2 * b.levels)
    expect(b.levels).toBeGreaterThanOrEqual(1)
  })
  expect(estimate(buildings, DEFAULT_OPTIONS)).toEqual(buildingsIn('sacramento'))
})

describe('capacity allocation', () => {
  const candidates: Candidate[] = [
    { id: 0, capacity: 5, floor: 90, delta: [1, 1, -7] },
    { id: 1, capacity: 3, floor: 10, delta: [-9, 0, 2] },
    { id: 2, capacity: 2, floor: 30, delta: [1, -8, 1] },
    { id: 3, capacity: 8, floor: 60, delta: [-5, -6, 0] },
  ]
  test('two complementary sites beat the largest site at the district peak', () => {
    const result = allocate([20, 19, 9], candidates, 5)
    expect(result.selected).toEqual([1, 2])
    expect(result.peak).toBe(12)
    expect(result.largestPeak).toBe(21)
    expect(result.capacity).toBe(5)
  })
  test('matches an independent brute-force subset check at every feasible budget', () => {
    const base = [24, 19, 12]
    for (let budget = 0; budget < 20; budget++) {
      let best = Infinity
      for (let mask = 0; mask < 16; mask++) {
        const subset = candidates.filter((_, i) => mask & (1 << i))
        if (sum(subset.map(b => b.capacity)) > budget) continue
        best = Math.min(best, Math.max(...base.map((n, h) => n + sum(subset.map(b => b.delta[h])))))
      }
      const actual = allocate(base, candidates, budget)
      expect(actual.peak).toBe(best)
      expect(actual.capacity).toBeLessThanOrEqual(budget)
    }
    expect(() => allocate(base, candidates, -1)).toThrow(RangeError)
  })
  test('limited maps show only installed tanks, keep budget, and preserve unallocated loads', () => {
    const buildings = buildingsIn('sacramento')
    const run = createPlanner(), options = { ...DEFAULT_OPTIONS, budgetKwh: 40000 }
    const scan = run({ buildings, weather: REPLAY, options })
    expect(scan.tankKwh).toBeLessThanOrEqual(40000)
    expect(scan.tankKwh).toBeGreaterThan(0)
    expect(scan.planPeak).toBeLessThanOrEqual(scan.allocation!.largestPeak + 1e-6)
    expect(scan.planPeak).toBeCloseTo(scan.allocation!.peak)
    const skipped = scan.buildings.find(b => b.tankKwh === 0 && b.kind && scan.plans[b.kind]?.worth)!
    expect(skipped.cutKw).toBe(0)
    for (let h = 0; h < 24; h++) {
      expect(colorOf(skipped, scan, 'plan', h)).toBe('#3A4556')
      expect(sum(scan.buildings.map(b => loadAt(b, b.kind ? scan.plans[b.kind] : undefined, h, true)))).toBeCloseTo(scan.planKw[h])
    }
    const unlimited = scanDistrict(buildings, scan.plans, REPLAY)
    expect(scan.uncappedPeak).toBeCloseTo(unlimited.planPeak)
    expect(run({ buildings, weather: REPLAY, options }).plans.office).toBe(scan.plans.office)
  })
})
