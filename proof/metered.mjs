// Replay an hourly chilled-water meter against a hypothetical dedicated chiller.
// All thermal values are hourly kWh of cold. No whole-building meter is added.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { copCool, followPlan, isEvening, optimize, score } from '../src/engine.ts'

const tank = { capKwh: 800, thickMm: 20, mat: 'bio5' }
const maxKw = 1000, cap = 100 // electrical chiller limit, then thermal charge limit
const clock = Array.from({ length: 24 }, (_, h) => (21 + h) % 24)

function load(tempC, thermal) {
  assert.equal(tempC.length, 24)
  assert.equal(thermal.length, 24)
  const coolKw = thermal.map((q, h) => q / copCool(tempC[h]))
  assert(coolKw.every(v => v >= 0 && v <= maxKw), 'Chiller capacity exceeded')
  return { clock, tempC, coolKw, otherKw: clock.map(() => 0), co2gPerKwh: null }
}

// Recompute the target from actual charge every hour so missing a target
// never creates a later catch-up spike or daytime charging.
function cappedTimer(day, initial) {
  const frozen = [initial], coolKw = []
  for (const [h, hour] of clock.entries()) {
    const s = frozen.at(-1)
    const target = hour >= 21 || hour < 6 ? Math.min(1, s + cap / tank.capKwh) : isEvening(hour) ? 0 : s
    const slice = { clock: [hour], tempC: [day.tempC[h]], coolKw: [day.coolKw[h]], otherKw: [0], co2gPerKwh: null }
    const step = followPlan(slice, tank, maxKw, [s, target], s)
    frozen.push(step.frozen[1])
    coolKw.push(step.coolKw[0])
  }
  return { frozen, ...score(day, coolKw) }
}

// Give each strategy its own state. Hindsight knows this window only.
let planStart = 0, timerStart = 0, profileStart = 0, hindsightStart = 0
const days = JSON.parse(readFileSync(0, 'utf8')).map(row => {
  const actual = load(row.tempC, row.thermal)
  const replay = (demand, start) => {
    const estimate = load(row.forecastC, demand)
    const schedule = optimize(estimate, tank, maxKw, 'peak', 80, start)
    return followPlan(actual, tank, maxKw, schedule.frozen, start)
  }
  const plan = replay(row.predicted, planStart)
  const profile = replay(row.profile, profileStart)
  const hindsight = optimize(actual, tank, maxKw, 'peak', 80, hindsightStart)
  const timer = cappedTimer(actual, timerStart)
  const result = {
    start: row.start, baselineKw: score(actual, actual.coolKw).peakKw,
    timerKw: timer.peakKw, planKw: plan.peakKw,
    profileKw: profile.peakKw, hindsightKw: hindsight.peakKw,
    profileStart, profileEnd: profile.frozen.at(-1), hindsightStart, hindsightEnd: hindsight.frozen.at(-1),
    maxTimerChargeKwThermal: Math.max(...timer.frozen.slice(1).map((x, h) => (x - timer.frozen[h]) * tank.capKwh)),
    timerStart, timerEnd: timer.frozen.at(-1), planStart, planEnd: plan.frozen.at(-1),
  }
  assert(result.maxTimerChargeKwThermal <= cap + 1e-8)
  timerStart = result.timerEnd
  planStart = result.planEnd
  profileStart = result.profileEnd
  hindsightStart = result.hindsightEnd
  return result
})
console.log(JSON.stringify(days))
