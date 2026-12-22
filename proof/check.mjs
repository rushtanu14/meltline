// node proof/check.mjs --check verifies the tracked golden output without writing.
// Run without --check only when regenerating both the golden output and LP inputs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as E from '../src/engine.ts'
const at = (f) => new URL('./out/' + f, import.meta.url), read = (f) => JSON.parse(fs.readFileSync(at(f)))
const model = read('model.json'), days = read('days.json'), max = model.maxKw, tank = { capKwh: 800, thickMm: 20, mat: 'bio5' }
for (const p of model.parity) assert.ok(Math.abs(E.predictKw(model, p.x) - p.kw) < 1e-6)
console.log('ok  JavaScript predictor matches Python')

const r1 = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, Math.round(v * 10) / 10]))
const golden = {}
for (const day of days) {
  const timer = day.clock.map((c) => (c >= 21 || c < 6 ? 1 : E.isEvening(c) ? -1 : 0))
  const g = (golden[day.id] = { none: r1(E.score(day, day.coolKw)), timer: r1(E.followMarks(day, tank, max, timer)) })
  for (const goal of ['peak', 'grid', 'co2']) g[goal] = r1(E.optimize(day, tank, max, goal))
  for (const t of [10, 40]) g['peak_' + t + 'mm'] = r1(E.optimize(day, { ...tank, thickMm: t }, max))
  g.peak_ice = r1(E.optimize(day, { ...tank, mat: 'ice' }, max))
  const hot = { ...day, tempC: day.tempC.map((t) => t + 2), coolKw: day.coolKwPlus2C }, plan = E.optimize(day, tank, max)
  g.plus2C = { none: r1(E.score(hot, hot.coolKw)), plannedOnForecast: r1(E.followPlan(hot, tank, max, plan.frozen)), perfectForesight: r1(E.optimize(hot, tank, max)) }
  console.log('\n' + day.label); console.table(Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'plus2C'))); console.table(g.plus2C)
}
let n = 0
for (const day of days) for (const mat in E.MATERIALS) for (const thickMm of [5, 10, 20, 40, 60]) for (const capKwh of [100, 800, 1600]) for (const goal of ['peak', 'grid', 'co2']) {
  const t = { capKwh, thickMm, mat }, r = E.optimize(day, t, max, goal, 40)
  assert.ok(r.peakKw <= E.score(day, day.coolKw).peakKw + 1e-6)
  // Integrate the growing layer independently of the solver's reach function.
  day.coolKw.forEach((_, h) => {
    const from = r.frozen[h], to = r.frozen[h + 1], charging = to >= from
    const m = E.MATERIALS[mat], half = thickMm / 2000
    const layer = (charging ? (to + from) / 2 : 1 - (to + from) / 2) * half
    const resistance = 1 / E.ASSUMED.film + layer / (charging ? m.kSolid : m.kLiquid)
    const dt = charging ? E.ASSUMED.chargeDt : E.ASSUMED.loop - m.melt
    const seconds = Math.abs(to - from) * half * m.rho * m.latent * 1000 * resistance / dt
    assert.ok(seconds <= 3600 + 1e-5)
    assert.ok(Number.isFinite(r.coolKw[h]) && r.coolKw[h] >= 0 && r.coolKw[h] <= max + 1e-6)
    assert.notEqual(E.stepKw(day, h, from, to, t, max), null)
  })
  n++
}
console.log(`ok  ${n} plans: all transitions satisfy modeled limits, never above the no-tank peak`)

const day = days[0], cut = (a) => a.slice(15, 20), small = { tempC: [20, 20, ...cut(day.tempC).slice(2)], coolKw: [60, 60, ...cut(day.coolKw).slice(2)], otherKw: cut(day.otherKw), clock: cut(day.clock), co2gPerKwh: cut(day.co2gPerKwh) }
const st = { capKwh: 300, thickMm: 10, mat: 'bio5' }; let brute = Infinity
;(function go(h, i, top) { if (h === 5) return void (brute = Math.min(brute, top)); for (let j = 0; j <= 5; j++) { const kw = E.stepKw(small, h, i / 5, j / 5, st, max); if (kw !== null) go(h + 1, j, Math.max(top, kw + small.otherKw[h])) } })(0, 0, 0)
assert.ok(Math.abs(brute - E.optimize(small, st, max, 'peak', 5).peakKw) < 0.05)
console.log('ok  optimizer equals brute force on a 5-hour case')
const t0 = performance.now(); E.optimize(day, tank, max); console.log('one optimize:', Math.round(performance.now() - t0), 'ms')
const results = { tank, maxKw: max, days: golden }
if (process.argv.includes('--check')) {
  assert.deepEqual(results, read('golden.json'), 'The solver and proof/out/golden.json disagree.')
  console.log('ok  tracked results match the current engine')
} else {
  fs.writeFileSync(at('golden.json'), JSON.stringify(results, null, 1))
  fs.writeFileSync(at('lp-input.json'), JSON.stringify({ need: day.coolKw.map((c, h) => c * E.copCool(day.tempC[h])), cool: day.tempC.map(E.copCool), freeze: day.tempC.map((t) => E.copFreeze(t, 'bio5')), other: day.otherKw, cap: 800, max, dp: E.optimize(day, { ...tank, thickMm: 5 }, max, 'peak', 200).peakKw }))
}
