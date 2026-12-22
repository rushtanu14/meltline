import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { optimize, followPlan, followMarks, score, isEvening } from '../src/engine.ts'
const { days, max } = JSON.parse(readFileSync(0, 'utf8'))
const tank = {capKwh:800, thickMm:20, mat:'bio5'}
const clock = Array.from({length:24}, (_, i) => (21 + i) % 24)
const timer = clock.map(c => c >= 21 || c < 6 ? 1 : isEvening(c) ? -1 : 0)
function evaluate({date, tempC, coolKw, otherKw, predictedOther, predictedNet, predictedLine}) {
  const actual = {clock, tempC, coolKw, otherKw, co2gPerKwh:null}
  const peakOf = plan => {
    assert(plan.coolKw.length === 24 && plan.coolKw.every(Number.isFinite))
    assert(plan.frozen.length === 25 && plan.frozen[0] === 0)
    return plan.peakKw
  }
  const simulate = prediction => {
    const estimate = {...actual, coolKw:prediction, otherKw:predictedOther}
    const plan = optimize(estimate, tank, max, 'peak', 80)
    return peakOf(followPlan(actual, tank, max, plan.frozen))
  }
  const base = score(actual, coolKw).peakKw
  const best = peakOf(optimize(actual, tank, max, 'peak', 80))
  assert(best <= base + 1e-6)
  const neural = simulate(predictedNet)
  return {date, high_c:Math.max(...tempC), no_tank_kw:base,
    timer_kw:peakOf(followMarks(actual, tank, max, timer)), line_kw:simulate(predictedLine),
    net_kw:neural, perfect_load_kw:best, net_reduction_pct:100*(base-neural)/base}
}
console.log(JSON.stringify(days.map(evaluate)))
