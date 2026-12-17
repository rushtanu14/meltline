// Feasibility proof of the Meltline engine. Pure functions, no dependencies.
// Units: kW, kWh, °C, kg, m, W/mK. One step = 1 hour, so kW and kWh are the same number.
export const MATERIALS = {
  bio5: { name: 'Bio-based PCM', melt: 5, latent: 187, rho: 880, kLiquid: 0.15, kSolid: 0.25 },
  wax6: { name: 'Paraffin PCM', melt: 6, latent: 185, rho: 768, kLiquid: 0.21, kSolid: 0.21 },
  ice: { name: 'Ice', melt: 0, latent: 334, rho: 917, kLiquid: 0.56, kSolid: 2.2 },
}
const K = 273.15, FILM = 500, LOOP = 9.5, CHARGE_DT = 5, APPROACH = 3, CONDENSER_DT = 15
const ETA = 2.5 / ((4 + K) / (35 + CONDENSER_DT - 4)) // fits the building's design COP of 2.5 at 35 °C
const cop = (outside, evaporator) => (ETA * (evaporator + K)) / (outside + CONDENSER_DT - evaporator)
export const copCool = (outside) => cop(outside, 4)
export const copFreeze = (outside, mat) => cop(outside, MATERIALS[mat].melt - CHARGE_DT - APPROACH)

// kW the tank can move at frozen fraction s. dir +1 freezes, -1 melts.
// Heat crosses a water film, then the layer that already changed phase. That layer gets thicker, so the rate falls.
export function rate(s, dir, { capKwh, thickMm, mat }) {
  const m = MATERIALS[mat], half = thickMm / 2000
  const area = (capKwh * 3600) / m.latent / (m.rho * half)
  const layer = (dir > 0 ? s : 1 - s) * half
  return (area * (dir > 0 ? CHARGE_DT : LOOP - m.melt)) / (1 / FILM + layer / (dir > 0 ? m.kSolid : m.kLiquid)) / 1000
}
// Furthest frozen fraction reachable in one hour.
export function reach(s, dir, tank) {
  const n = 20
  for (let i = 0; i < n; i++) s = Math.min(1, Math.max(0, s + (dir * rate(s, dir, tank)) / n / tank.capKwh))
  return s
}
// Cooling electricity (kW) when the tank goes from s to next in hour h, or null if physics forbids it.
export function stepKw(day, h, s, next, tank, maxKw) {
  const t = day.tempC[h], need = day.coolKw[h] * copCool(t), moved = (next - s) * tank.capKwh
  if (moved > 0 && next > reach(s, 1, tank) + 1e-9) return null
  if (moved < 0 && (next < reach(s, -1, tank) - 1e-9 || -moved > need + 1e-9)) return null
  const kw = (need + Math.min(moved, 0)) / copCool(t) + Math.max(moved, 0) / copFreeze(t, tank.mat)
  return kw > maxKw + 1e-9 ? null : kw
}
export const isEvening = (clock) => clock >= 16 && clock < 21
export function score(day, kw) {
  const total = kw.map((e, h) => e + day.otherKw[h]), peakKw = Math.max(...total)
  return {
    peakKw, peakClock: day.clock[total.indexOf(peakKw)],
    eveningKw: Math.max(...total.filter((_, h) => isEvening(day.clock[h]))),
    kwh: kw.reduce((a, b) => a + b, 0),
    co2Kg: day.co2gPerKwh ? kw.reduce((a, e, h) => a + (e * day.co2gPerKwh[h]) / 1000, 0) : null,
  }
}
// goal 'peak' lowers the highest hour, 'grid' lowers 4-9 PM, 'co2' lowers carbon.
// No goal may push the building above its no-tank peak. Ties go to the lower-carbon plan (lower energy if carbon is unknown).
export function optimize(day, tank, maxKw, goal = 'peak', levels = 80) {
  const n = day.coolKw.length, L = levels, cost = []
  for (let h = 0; h < n; h++) cost.push(Array.from({ length: L + 1 }, (_, i) => Array.from({ length: L + 1 }, (_, j) => stepKw(day, h, i / L, j / L, tank, maxKw))))
  const solve = (cap) => {
    let value = Array(L + 1).fill(0)
    const choice = []
    for (let h = n - 1; h >= 0; h--) {
      const v = Array(L + 1).fill(Infinity), pick = [], limit = cap(h) + 1e-9, w = day.co2gPerKwh?.[h] ?? 1
      for (let i = 0; i <= L; i++) for (let j = 0; j <= L; j++) {
        const kw = cost[h][i][j]
        if (kw === null || kw + day.otherKw[h] > limit) continue
        if (value[j] + kw * w < v[i]) { v[i] = value[j] + kw * w; pick[i] = j }
      }
      value = v; choice[h] = pick
    }
    if (value[0] === Infinity) return null
    const frozen = [0], coolKw = []
    for (let h = 0, i = 0; h < n; h++) { const j = choice[h][i]; coolKw.push(cost[h][i][j]); frozen.push(j / L); i = j }
    return { frozen, coolKw }
  }
  const noTank = score(day, day.coolKw).peakKw
  let best = solve(() => noTank), lo = 0, hi = noTank
  if (goal !== 'co2') for (let k = 0; k < 16; k++) {
    const mid = (lo + hi) / 2, r = solve((h) => (goal === 'grid' && !isEvening(day.clock[h]) ? noTank : mid))
    if (r) { best = r; hi = mid } else lo = mid
  }
  return { ...best, ...score(day, best.coolKw) }
}
// Runs a target plan against a day and trims whatever physics forbids. Used for hand-drawn plans and wrong forecasts.
function run(day, tank, maxKw, target) {
  let s = 0
  const frozen = [0], coolKw = []
  for (let h = 0; h < day.coolKw.length; h++) {
    const t = day.tempC[h], need = day.coolKw[h] * copCool(t)
    let next = Math.min(reach(s, 1, tank), Math.max(reach(s, -1, tank), target(h, s)))
    next = Math.max(next, s - need / tank.capKwh)
    if (next > s) next = Math.min(next, s + (Math.max(0, maxKw - day.coolKw[h]) * copFreeze(t, tank.mat)) / tank.capKwh)
    coolKw.push(stepKw(day, h, s, next, tank, maxKw)); s = next; frozen.push(s)
  }
  return { frozen, coolKw, ...score(day, coolKw) }
}
// marks[h]: 1 freeze, 0 rest, -1 melt
export const followMarks = (day, tank, maxKw, marks) => run(day, tank, maxKw, (h, s) => (marks[h] > 0 ? 1 : marks[h] < 0 ? 0 : s))
export const followPlan = (day, tank, maxKw, frozen) => run(day, tank, maxKw, (h) => frozen[h + 1])
export function predictKw(model, x) {
  let a = x.map((v, i) => (v - model.mean[i]) / model.scale[i])
  model.weights.forEach((W, l) => {
    const out = model.bias[l].map((b, j) => a.reduce((sum, v, i) => sum + v * W[i][j], b))
    a = l < model.weights.length - 1 ? out.map((v) => Math.max(0, v)) : out
  })
  return Math.min(model.maxKw, Math.max(0, a[0]))
}
