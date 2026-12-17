// The Meltline engine. Pure functions, no dependencies; proof/check.mjs and the tests run this same file.
// Units: kW, kWh, °C, kg, m, W/mK. One step = 1 hour, so kW and kWh are the same number.
export type Goal = 'peak' | 'grid' | 'co2'
export type Material = 'bio5' | 'wax6' | 'ice'
export type Tank = { capKwh: number; thickMm: number; mat: Material }
// 24 hours, 9 PM to 9 PM local time.
export type Day = {
  id: string; label: string; place: string
  source: 'replay' | 'forecast' | 'saved'; savedOn?: string
  clock: number[]; tempC: number[]; wetBulbC?: number[]
  coolKw: number[]; coolKwPlus2C: number[]; otherKw: number[]
  co2gPerKwh: number[] | null // null for live cities
}
export type Score = { peakKw: number; peakClock: number; eveningKw: number; kwh: number; co2Kg: number | null }
export type Plan = Score & { frozen: number[]; coolKw: number[] } // frozen has 25 values, 0 to 1, starting at 0
export type Model = {
  mean: number[]; scale: number[]; weights: number[][][]; bias: number[][]; maxKw: number
  trainedTempC: number[]; trainedWetBulbC: number[]; otherKwWeekday: number[]; otherKwWeekend: number[]
}

export const MATERIALS = {
  bio5: { name: 'Bio-based PCM', melt: 5, latent: 187, rho: 880, kLiquid: 0.15, kSolid: 0.25 },
  wax6: { name: 'Paraffin PCM', melt: 6, latent: 185, rho: 768, kLiquid: 0.21, kSolid: 0.21 },
  ice: { name: 'Ice', melt: 0, latent: 334, rho: 917, kLiquid: 0.56, kSolid: 2.2 },
}
export const ASSUMED = { film: 500, loop: 9.5, chargeDt: 5, approach: 3, condenserDt: 15 }
const K = 273.15, { film: FILM, loop: LOOP, chargeDt: CHARGE_DT, approach: APPROACH, condenserDt: CONDENSER_DT } = ASSUMED
const ETA = 2.5 / ((4 + K) / (35 + CONDENSER_DT - 4)) // fits the building's design COP of 2.5 at 35 °C
const cop = (outside: number, evaporator: number) => (ETA * (evaporator + K)) / (outside + CONDENSER_DT - evaporator)
export const copCool = (outside: number) => cop(outside, 4)
export const copFreeze = (outside: number, mat: Material) => cop(outside, MATERIALS[mat].melt - CHARGE_DT - APPROACH)

// kW the tank can move at frozen fraction s. dir +1 freezes, -1 melts.
// Heat crosses a water film, then the layer that already changed phase. That layer gets thicker, so the rate falls.
export function rate(s: number, dir: 1 | -1, { capKwh, thickMm, mat }: Tank) {
  const m = MATERIALS[mat], half = thickMm / 2000
  const area = (capKwh * 3600) / m.latent / (m.rho * half)
  const layer = (dir > 0 ? s : 1 - s) * half
  return (area * (dir > 0 ? CHARGE_DT : LOOP - m.melt)) / (1 / FILM + layer / (dir > 0 ? m.kSolid : m.kLiquid)) / 1000
}
// Furthest frozen fraction reachable in one hour.
export function reach(s: number, dir: 1 | -1, tank: Tank) {
  const n = 20
  for (let i = 0; i < n; i++) s = Math.min(1, Math.max(0, s + (dir * rate(s, dir, tank)) / n / tank.capKwh))
  return s
}
type Hours = Pick<Day, 'clock' | 'tempC' | 'coolKw' | 'otherKw' | 'co2gPerKwh'>
// Cooling electricity (kW) when the tank goes from s to next in hour h, or null if physics forbids it.
export function stepKw(day: Hours, h: number, s: number, next: number, tank: Tank, maxKw: number) {
  const t = day.tempC[h], need = day.coolKw[h] * copCool(t), moved = (next - s) * tank.capKwh
  if (moved > 0 && next > reach(s, 1, tank) + 1e-9) return null
  if (moved < 0 && (next < reach(s, -1, tank) - 1e-9 || -moved > need + 1e-9)) return null
  const kw = (need + Math.min(moved, 0)) / copCool(t) + Math.max(moved, 0) / copFreeze(t, tank.mat)
  return kw > maxKw + 1e-9 ? null : kw
}
export const isEvening = (clock: number) => clock >= 16 && clock < 21
export function score(day: Hours, kw: number[]): Score {
  const total = kw.map((e, h) => e + day.otherKw[h]), peakKw = Math.max(...total), co2 = day.co2gPerKwh
  return {
    peakKw, peakClock: day.clock[total.indexOf(peakKw)],
    eveningKw: Math.max(...total.filter((_, h) => isEvening(day.clock[h]))),
    kwh: kw.reduce((a, b) => a + b, 0),
    co2Kg: co2 ? kw.reduce((a, e, h) => a + (e * co2[h]) / 1000, 0) : null,
  }
}
// goal 'peak' lowers the highest hour, 'grid' lowers 4-9 PM, 'co2' lowers carbon.
// No goal may push the building above its no-tank peak. Ties go to the lower-carbon plan (lower energy if carbon is unknown).
export function optimize(day: Hours, tank: Tank, maxKw: number, goal: Goal = 'peak', levels = 80): Plan {
  const n = day.coolKw.length, L = levels, cost: (number | null)[][][] = []
  for (let h = 0; h < n; h++) cost.push(Array.from({ length: L + 1 }, (_, i) => Array.from({ length: L + 1 }, (_, j) => stepKw(day, h, i / L, j / L, tank, maxKw))))
  const solve = (cap: (h: number) => number) => {
    let value: number[] = Array(L + 1).fill(0)
    const choice: number[][] = []
    for (let h = n - 1; h >= 0; h--) {
      const v: number[] = Array(L + 1).fill(Infinity), pick: number[] = [], limit = cap(h) + 1e-9, w = day.co2gPerKwh?.[h] ?? 1
      for (let i = 0; i <= L; i++) for (let j = 0; j <= L; j++) {
        const kw = cost[h][i][j]
        if (kw === null || kw + day.otherKw[h] > limit) continue
        if (value[j] + kw * w < v[i]) { v[i] = value[j] + kw * w; pick[i] = j }
      }
      value = v; choice[h] = pick
    }
    if (value[0] === Infinity) return null
    const frozen = [0], coolKw: number[] = []
    for (let h = 0, i = 0; h < n; h++) { const j = choice[h][i]; coolKw.push(cost[h][i][j]!); frozen.push(j / L); i = j }
    return { frozen, coolKw }
  }
  const noTank = score(day, day.coolKw).peakKw
  let best = solve(() => noTank)!, lo = 0, hi = noTank // the do-nothing path always fits under the no-tank peak
  if (goal !== 'co2') for (let k = 0; k < 16; k++) {
    const mid = (lo + hi) / 2, r = solve((h) => (goal === 'grid' && !isEvening(day.clock[h]) ? noTank : mid))
    if (r) { best = r; hi = mid } else lo = mid
  }
  return { ...best, ...score(day, best.coolKw) }
}
// Runs a target plan against a day and trims whatever physics forbids. Used for hand-drawn plans and wrong forecasts.
function run(day: Hours, tank: Tank, maxKw: number, target: (h: number, s: number) => number): Plan {
  let s = 0
  const frozen = [0], coolKw: number[] = []
  for (let h = 0; h < day.coolKw.length; h++) {
    const t = day.tempC[h], need = day.coolKw[h] * copCool(t)
    let next = Math.min(reach(s, 1, tank), Math.max(reach(s, -1, tank), target(h, s)))
    next = Math.max(next, s - need / tank.capKwh)
    if (next > s) next = Math.min(next, s + (Math.max(0, maxKw - day.coolKw[h]) * copFreeze(t, tank.mat)) / tank.capKwh)
    coolKw.push(stepKw(day, h, s, next, tank, maxKw)!); s = next; frozen.push(s)
  }
  return { frozen, coolKw, ...score(day, coolKw) }
}
export type Mark = -1 | 0 | 1 // 1 freeze, 0 rest, -1 melt
export const followMarks = (day: Hours, tank: Tank, maxKw: number, marks: Mark[]) => run(day, tank, maxKw, (h, s) => (marks[h] > 0 ? 1 : marks[h] < 0 ? 0 : s))
export const followPlan = (day: Hours, tank: Tank, maxKw: number, frozen: number[]) => run(day, tank, maxKw, (h) => frozen[h + 1])
// The same day, 2 °C hotter than forecast.
export const hotter = (day: Day): Day => ({ ...day, tempC: day.tempC.map((t) => t + 2), coolKw: day.coolKwPlus2C })

export function predictKw(model: Model, x: number[]) {
  let a = x.map((v, i) => (v - model.mean[i]) / model.scale[i])
  model.weights.forEach((W, l) => {
    const out = model.bias[l].map((b, j) => a.reduce((sum, v, i) => sum + v * W[i][j], b))
    a = l < model.weights.length - 1 ? out.map((v) => Math.max(0, v)) : out
  })
  return Math.min(model.maxKw, Math.max(0, a[0]))
}
