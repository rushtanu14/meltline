// The city scan: OpenStreetMap footprints + one cooling model per building type (trained on NREL ComStock) + Meltline's optimizer.
// Every load, tank size and plan scales with floor area, so each type is planned once for 1000 m² and scaled to each building.
import profilesJson from '../proof/out/types.json'
import replayJson from '../proof/out/replay.json'
import { MATERIALS, assertSupportedDay, optimize, predictKw, score, type Model, type Plan, type Score, type Tank } from './engine'
import { allocate, type Allocation } from './allocation'
import { num, spans } from './format'
import type { Hourly } from './live'

export type Kind = 'office' | 'retail' | 'school' | 'hotel' | 'restaurant' | 'health'
export type Use = Kind | 'home' | 'other'
type Profile = { label: string; mean: number[]; scale: number[]; weights: number[][][]; bias: number[][]; maxW: number; otherWeekday: number[]; otherWeekend: number[]; peakW: number }
export const PROFILES = profilesJson.classes as unknown as Record<Kind, Profile>
export const PROFILE_SOURCE = profilesJson.source
export const KINDS = Object.keys(PROFILES) as Kind[]
export const isKind = (u: Use): u is Kind => u in PROFILES
export const TRAINED_MAX_C = 42.7 // hottest hour in the ComStock 2018 weather the type models learned from
export const A0 = 1000 // m² of floor each type is planned for; W/m² times 1000 m² is kW, so the numbers carry straight over

import type { Building } from './geometry'
export { typeOf, ringArea, parseBuildings, parseBuildingData, STOREY_M, type Building, type OsmElement } from './geometry'

// ---------- Weather and per-type plans ----------
export type Weather = { label: string; source: 'forecast' | 'saved' | 'replay'; savedOn?: string; clock: number[]; tempC: number[]; wetBulbC: number[]; weekend: boolean[]; modelClock?: number[]; modelWeekend?: boolean[]; rows: number[][] }
export const fromHourly = (w: Hourly, label: string, source: Weather['source'], savedOn?: string): Weather =>
  ({ label, source, savedOn, clock: w.clock, tempC: w.tempC, wetBulbC: w.wetBulbC, weekend: w.weekend, modelClock: w.modelClock, modelWeekend: w.modelWeekend, rows: w.rows(0) })
export const REPLAY: Weather = { label: replayJson.label, source: 'replay', clock: replayJson.clock, modelClock: replayJson.clock.map(h => (h + 23) % 24), tempC: replayJson.tempC, wetBulbC: replayJson.wetBulbC, weekend: replayJson.rows.map((r) => r[10] === 1), rows: replayJson.rows }

const models = {} as Record<Kind, Model>
const modelOf = (k: Kind) => (models[k] ??= { ...PROFILES[k], maxKw: PROFILES[k].maxW, trainedTempC: [], trainedWetBulbC: [], otherKwWeekday: [], otherKwWeekend: [] })
// One type's day for 1000 m² of floor: cooling electricity from its neural net, everything else from ComStock's warm-month average.
export function kindDay(k: Kind, w: Weather) {
  const p = PROFILES[k]
  return { clock: w.clock, tempC: w.tempC, co2gPerKwh: null, coolKw: w.rows.map((x) => predictKw(modelOf(k), x)), otherKw: w.clock.map((h, i) => ((w.modelWeekend?.[i] ?? w.weekend[i]) ? p.otherWeekend : p.otherWeekday)[w.modelClock?.[i] ?? h]) }
}
export type KindPlan = { kind: Kind; kwhPerM2: number; base: Score; plan: Plan; otherKw: number[]; baseCoolKw: number[]; worth: boolean }
export const SIZES = [0.04, 0.08, 0.14, 0.22] // kWh of stored cold per m² of floor
const tankFor = (kwhPerM2: number): Tank => ({ capKwh: kwhPerM2 * A0, thickMm: 20, mat: 'bio5' })
// Tries each tank size and keeps the smallest one that gets 85% of the best peak cut: past that, more tank buys little.
export function planKind(k: Kind, w: Weather, levels = 32): KindPlan {
  const day = kindDay(k, w), maxKw = PROFILES[k].maxW, base = score(day, day.coolKw)
  const tries = SIZES.map((s) => ({ s, plan: optimize(day, tankFor(s), maxKw, 'peak', levels) }))
  const best = Math.max(...tries.map((t) => base.peakKw - t.plan.peakKw))
  const pick = tries.find((t) => base.peakKw - t.plan.peakKw >= 0.85 * best - 1e-9)!
  // Worth it only when the cut is real and cooling is a real share of the load: a mild day shaves a sliver of cooling off a big lighting load.
  const worth = best / base.peakKw >= 0.05 && Math.max(...day.coolKw) >= 0.25 * PROFILES[k].peakW
  return { kind: k, kwhPerM2: pick.s, base, plan: pick.plan, otherKw: day.otherKw, baseCoolKw: day.coolKw, worth }
}
export function planKinds(kinds: Kind[], w: Weather): Partial<Record<Kind, KindPlan>> {
  // Unsupported days have no eligible schedules. The UI checks the domain
  // before planning so that the reason can be shown directly.
  try { assertSupportedDay(w) } catch (error) {
    if (error instanceof RangeError) return {}
    throw error
  }
  return Object.fromEntries(kinds.map(k => [k, planKind(k, w)]))
}

// ---------- The district ----------
export type Action = 'freeze' | 'melt' | 'idle'
export const actionAt = (p: KindPlan | undefined, h: number): Action => {
  const d = p ? p.plan.frozen[h + 1] - p.plan.frozen[h] : 0
  return d > 0.005 ? 'freeze' : d < -0.005 ? 'melt' : 'idle'
}
export type Scanned = Building & { kind?: Kind; scale: number; peakKw: number; cutKw: number; tankKwh: number; pcmM3: number }
export type Scan = { buildings: Scanned[]; plans: Partial<Record<Kind, KindPlan>>; weather: Weather
  baseKw: number[]; planKw: number[]; basePeak: number; planPeak: number; peakClock: number; planPeakClock: number
  baseKwh: number; planKwh: number; tankKwh: number; pcmM3: number; floorM2: number; modeled: number; maxHourKw: number; maxCutKw: number
  uncappedPeak: number; allocation: Allocation | null }
const pcm = MATERIALS.bio5
export const loadAt = (b: Scanned, p: KindPlan | undefined, h: number, planned = false) =>
  p ? ((planned && b.tankKwh > 0 ? p.plan.coolKw[h] : p.baseCoolKw[h]) + p.otherKw[h]) * b.scale : 0

function scaled(b: Building, p?: KindPlan): Scanned {
  if (!p) return { ...b, scale: 0, peakKw: 0, cutKw: 0, tankKwh: 0, pcmM3: 0 }
  const scale = b.floorM2 / A0, tankKwh = p.worth ? p.kwhPerM2 * b.floorM2 : 0
  return { ...b, kind: p.kind, scale, peakKw: p.base.peakKw * scale, cutKw: p.worth ? (p.base.peakKw - p.plan.peakKw) * scale : 0,
    tankKwh, pcmM3: (tankKwh * 3600) / pcm.latent / pcm.rho }
}
const sum = (v: number[]) => v.reduce((n, x) => n + x, 0)

export function scanDistrict(buildings: Building[], plans: Partial<Record<Kind, KindPlan>>, weather: Weather, limit: number | null = null): Scan {
  const all = buildings.map(b => scaled(b, isKind(b.use) ? plans[b.use] : undefined))
  const modeled = all.filter(b => b.kind)
  const baseline = weather.clock.map((_, h) => sum(modeled.map(b => loadAt(b, plans[b.kind!], h))))
  const candidates = modeled.filter(b => b.tankKwh > 0).map(b => {
    const p = plans[b.kind!]!
    return { id: b.id, floor: b.floorM2, capacity: b.tankKwh, delta: weather.clock.map((_, h) => (p.plan.coolKw[h] - p.baseCoolKw[h]) * b.scale) }
  })
  const total = (ids?: Set<number>) => baseline.map((v, h) => v + candidates.reduce((n, c) => n + (!ids || ids.has(c.id) ? c.delta[h] : 0), 0))
  const unrestricted = total(), allocation = limit === null ? null : allocate(baseline, candidates, limit)
  const chosen = allocation ? new Set(allocation.selected) : null
  const planKw = chosen ? total(chosen) : unrestricted
  const out = chosen ? all.map(b => b.tankKwh > 0 && !chosen.has(b.id) ? { ...b, cutKw: 0, tankKwh: 0, pcmM3: 0 } : b) : all
  const basePeak = Math.max(...baseline), planPeak = Math.max(...planKw), tankKwh = sum(out.map(b => b.tankKwh))
  return { buildings: out, plans, weather, baseKw: baseline, planKw, basePeak, planPeak, peakClock: weather.clock[baseline.indexOf(basePeak)],
    planPeakClock: weather.clock[planKw.indexOf(planPeak)], baseKwh: sum(baseline), planKwh: sum(planKw),
    tankKwh, pcmM3: (tankKwh * 3600) / pcm.latent / pcm.rho, floorM2: sum(modeled.map(b => b.floorM2)), modeled: modeled.length,
    maxHourKw: Math.max(0, ...out.map(b => b.peakKw)), maxCutKw: Math.max(0, ...out.map(b => b.cutKw)),
    uncappedPeak: Math.max(...unrestricted), allocation }
}

// ---------- Color coding (validated with the dataviz palette checker on #0B0F17) ----------
export type ColorMode = 'load' | 'plan' | 'savings' | 'type'
export const ACTION_COLOR: Record<Action, string> = { freeze: '#338CED', melt: '#10B981', idle: '#3A4556' } // blue/green: CVD ΔE 22.1, normal 23.4
export const NOT_MODELED = '#2A3341'
export const TYPE_GROUPS = [
  { label: 'Offices', color: '#338CED', uses: ['office'] },
  { label: 'Shops & food', color: '#E76624', uses: ['retail', 'restaurant'] },
  { label: 'Schools, hotels & care', color: '#00A888', uses: ['school', 'hotel', 'health'] },
] as const // a map shows every pair at once, so only the first three categorical slots are used (all-pairs CVD ΔE 12.8)
export const LOAD_RAMP = ['#2B2418', '#5E3D10', '#9C5C0B', '#D97706', '#F59E0B', '#FCD34D'] // one hue, dark to bright: amber means grid strain
export const SAVE_RAMP = ['#142A23', '#0F5C45', '#0E8F63', '#10B981', '#6EE7B7']
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
export function ramp(stops: readonly string[], t: number) {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i
  const [a, b] = [hex(stops[i]), hex(stops[i + 1])]
  return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * f).toString(16).padStart(2, '0')).join('')
}
const logT = (v: number, max: number) => (max > 0 ? Math.log1p(v) / Math.log1p(max) : 0)
export function colorOf(b: Scanned, s: Scan, mode: ColorMode, h: number) {
  const p = b.kind && s.plans[b.kind]
  if (mode === 'type') return TYPE_GROUPS.find((g) => (g.uses as readonly Use[]).includes(b.use))?.color ?? NOT_MODELED
  if (!p) return NOT_MODELED
  if (mode === 'load') return ramp(LOAD_RAMP, logT(loadAt(b, p, h), s.maxHourKw))
  if (mode === 'savings') return b.cutKw > 0 ? ramp(SAVE_RAMP, logT(b.cutKw, s.maxCutKw)) : ACTION_COLOR.idle
  return b.tankKwh > 0 ? ACTION_COLOR[actionAt(p, h)] : ACTION_COLOR.idle
}

// ---------- Suggestions ----------
export type Tip = { tone: 'do' | 'info' | 'warn'; title: string; body: string }
const kindLabel = (k: Kind) => PROFILES[k].label
export const placeName = (b: Scanned) => b.name ?? `${b.guessed ? 'Untyped building' : kindLabel(b.kind ?? 'office')} · ${num(b.floorM2)} m²`
export function tips(s: Scan): Tip[] {
  const w = s.weather, out: Tip[] = [], tMax = Math.max(...w.tempC)
  const cut = s.basePeak - s.planPeak
  if (!s.modeled) return [{ tone: 'info', title: 'No commercial buildings found here', body: 'ComStock models offices, shops, schools, hotels, restaurants and clinics. Try a downtown.' }]
  if (!s.tankKwh) {
    out.push({ tone: 'warn', title: s.allocation ? 'No tanks selected' : 'Skip charging tonight',
      body: s.allocation ? 'No combination was selected under this limit. Try a larger storage budget or reset the estimates.' : 'No building type met the cooling demand and peak reduction thresholds on this day.' })
  } else if (cut < 1e-6) {
    out.push({ tone: 'warn', title: cut < -1e-6 ? 'District peak rises' : 'District peak unchanged',
      body: 'Some individual peaks fall, but the combined district peak does not. These tank sizes describe a simulation, not an installation recommendation.' })
  } else {
    const types = (Object.values(s.plans) as KindPlan[]).filter(p => floorOf(s, p.kind) > 0).sort((a, b) => floorOf(s, b.kind) - floorOf(s, a.kind))
    const top = types[0], sp = top && spans(top.plan.frozen, w.clock)
    if (sp?.freeze && sp.melt) out.push({ tone: 'do', title: `Freeze ${sp.freeze}, melt ${sp.melt}`, body: `This schedule applies to the selected ${kindLabel(top.kind).toLowerCase()} buildings, covering ${Math.round(100 * floorOf(s, top.kind) / s.floorM2)}% of modeled floor area.` })
    const big = [...s.buildings].sort((a, b) => b.cutKw - a.cutKw).slice(0, 3).filter((b) => b.cutKw > 0)
    if (big.length) out.push({ tone: 'do', title: 'Largest individual peak cuts', body: big.map(b => `${placeName(b)} saves ${num(b.cutKw)} kW with ${num(b.tankKwh)} kWh of storage`).join('. ') + '.' })
  }
  const delta = s.planKwh - s.baseKwh
  out.push({ tone: delta > 0.5 ? 'warn' : 'info', title: Math.abs(delta) < 0.5 ? 'No material change in daily electricity' : `${num(Math.abs(delta))} kWh ${delta > 0 ? 'more' : 'less'} electricity`,
    body: `Over 24 hours, the modeled district uses ${num(s.baseKwh)} kWh without storage and ${num(s.planKwh)} kWh with this plan.` })
  if (tMax > TRAINED_MAX_C) out.push({ tone: 'warn', title: 'Hotter than the models have seen', body: `This day reaches ${tMax.toFixed(1)} °C. The models trained on weather up to ${TRAINED_MAX_C} °C. Treat these numbers as rough estimates.` })
  return out
}
const floorOf = (s: Scan, k: Kind) => s.buildings.reduce((a, b) => a + (b.kind === k && b.tankKwh ? b.floorM2 : 0), 0)
export const mw = (kw: number) => (kw >= 1000 ? `${(kw / 1000).toFixed(kw >= 10000 ? 1 : 2)} MW` : `${num(kw)} kW`)
