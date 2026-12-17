import { expect, test } from 'vitest'
import { followMarks, followPlan, hotter, isEvening, MATERIALS, optimize, predictKw, score, stepKw, type Day, type Goal, type Material } from '../src/engine'
import modelJson from '../proof/out/model.json'
import daysJson from '../proof/out/days.json'
import golden from '../proof/out/golden.json'

const model = modelJson as typeof modelJson & { weights: number[][][] }, days = daysJson as Day[], max = model.maxKw, tank = golden.tank as { capKwh: number; thickMm: number; mat: Material }
const near = (got: object, want: object) => { for (const [k, v] of Object.entries(want)) expect(Math.abs((got as Record<string, number>)[k] - (v as number)), k).toBeLessThanOrEqual(0.051) }

test('predictor matches Python on the parity rows', () => {
  for (const p of model.parity) expect(Math.abs(predictKw(model, p.x) - p.kw)).toBeLessThan(1e-6)
  expect(Math.max(...days[0].coolKw)).toBeCloseTo(198.3, 1)
})

test.each(days.map((d) => [d.id, d] as const))('golden numbers: %s', (id, day) => {
  const g = golden.days[id as keyof typeof golden.days], timer = day.clock.map((c) => (c >= 21 || c < 6 ? 1 : isEvening(c) ? -1 : 0))
  near(score(day, day.coolKw), g.none)
  near(followMarks(day, tank, max, timer as (1 | 0 | -1)[]), g.timer)
  for (const goal of ['peak', 'grid', 'co2'] as Goal[]) near(optimize(day, tank, max, goal), g[goal])
  near(optimize(day, { ...tank, thickMm: 40 }, max), g.peak_40mm)
  near(optimize(day, { ...tank, mat: 'ice' }, max), g.peak_ice)
  const plan = optimize(day, tank, max)
  near(followPlan(hotter(day), tank, max, plan.frozen), g.plus2C.plannedOnForecast)
})

test('no plan ever beats physics or goes above the no-tank peak', () => {
  for (const day of days) for (const mat of Object.keys(MATERIALS) as Material[]) for (const thickMm of [10, 60]) for (const capKwh of [200, 1600]) for (const goal of ['peak', 'grid', 'co2'] as Goal[]) {
    const t = { capKwh, thickMm, mat }, r = optimize(day, t, max, goal, 20)
    expect(r.peakKw).toBeLessThanOrEqual(score(day, day.coolKw).peakKw + 1e-6)
    day.coolKw.forEach((_, h) => expect(stepKw(day, h, r.frozen[h], r.frozen[h + 1], t, max)).not.toBeNull())
  }
})
