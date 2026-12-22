import { expect, test } from 'vitest'
import { ASSUMED, MATERIALS, followMarks, followOverrides, followPlan, optimize, reach, stepKw, type Day, type Material } from '../src/engine'
import model from '../proof/out/model.json'
import days from '../proof/out/days.json'

const tank = { mat: 'bio5' as const, capKwh: 800, thickMm: 20 }
const day = days[0] as Day
const max = model.maxKw

test('integrating growing-layer resistance takes one hour or hits a tank boundary', () => {
  for (const mat of Object.keys(MATERIALS) as Material[]) {
    const material = MATERIALS[mat]
    for (const thickMm of [5, 10, 20, 40, 60]) for (const dir of [1, -1] as const) {
      for (const start of [0, 0.01, 0.19, 0.5, 0.92, 1]) {
        const end = reach(start, dir, { ...tank, mat, thickMm })
        const delta = (end - start) * dir
        const mean = dir === 1 ? (end + start) / 2 : 1 - (end + start) / 2
        const depth = thickMm / 2000
        const resistance = 1 / ASSUMED.film + depth * mean / (dir === 1 ? material.kSolid : material.kLiquid)
        const dt = dir === 1 ? ASSUMED.chargeDt : ASSUMED.loop - material.melt
        const seconds = delta * depth * material.rho * material.latent * 1000 * resistance / dt
        expect(delta).toBeGreaterThanOrEqual(0)
        if (end === 0 || end === 1) expect(seconds).toBeLessThanOrEqual(3600 + 1e-6)
        else expect(seconds).toBeCloseTo(3600, 6)
      }
    }
  }
})

test('arbitrary carry state survives the day boundary without rounding or phantom charging', () => {
  const start = 0.30977
  const plan = optimize(day, tank, max, 'peak', 40, start)
  expect(plan.frozen[0]).toBe(start)
  expect(followMarks(day, tank, max, Array(24).fill(0), start).frozen).toEqual(Array(25).fill(start))
  const replay = followPlan(day, tank, max, plan.frozen, start)
  for (let h = 0; h < 24; h++) {
    expect(replay.coolKw[h]).toBeCloseTo(plan.coolKw[h], 8)
    expect(stepKw(day, h, plan.frozen[h], plan.frozen[h+1], tank, max)).not.toBeNull()
  }
})

test('manual overrides preserve fractional targets before the edited hour', () => {
  const base = optimize(day, tank, max)
  const overrides = Array(24).fill(null)
  overrides[0] = -1
  expect(followOverrides(day, tank, max, base.frozen, overrides).frozen).toEqual(base.frozen)
  const i = base.frozen.findIndex(x => x > 0) - 1
  overrides[i] = 0
  const result = followOverrides(day, tank, max, base.frozen, overrides)
  expect(result.frozen.slice(0,i+1)).toEqual(base.frozen.slice(0,i+1))
  expect(result.frozen[i+1]).toBe(0)
})

test.each([-10.9, -11, -11.1, -22, Infinity, NaN])('unsupported %s °C fails explicitly', t => {
  const cold = { ...day, tempC: [t, ...day.tempC.slice(1)] }
  expect(stepKw(cold, 0, 0, 0, tank, max)).toBeNull()
  expect(() => optimize(cold, tank, max)).toThrow(RangeError)
  expect(() => followMarks(cold, tank, max, Array(24).fill(0))).toThrow(RangeError)
})

test('malformed or infeasible plans cannot return NaN', () => {
  expect(() => optimize(day, tank, 0.1)).toThrow(/feasible/i)
  expect(() => followPlan(day, tank, max, [])).toThrow()
  expect(() => optimize(day, { ...tank, capKwh: 0 }, max)).toThrow()
  expect(stepKw(day, 0, 0, NaN, tank, max)).toBeNull()
})
