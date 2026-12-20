// The city scan: OpenStreetMap footprints + one cooling model per building type (trained on NREL ComStock) + Meltline's optimizer.
// Every load, tank size and plan scales with floor area, so each type is planned once for 1000 m² and scaled to each building.
import profilesJson from '../proof/out/types.json'
import replayJson from '../proof/out/replay.json'
import { MATERIALS, copCool, copFreeze, optimize, predictKw, score, type Model, type Plan, type Score, type Tank } from './engine'
import { clockLabel, num, spans } from './format'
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

// ---------- OpenStreetMap tags to building use ----------
const BY_AMENITY: Record<string, Use> = {
  restaurant: 'restaurant', cafe: 'restaurant', fast_food: 'restaurant', bar: 'restaurant', pub: 'restaurant', food_court: 'restaurant', ice_cream: 'restaurant',
  school: 'school', university: 'school', college: 'school', kindergarten: 'school',
  hospital: 'health', clinic: 'health', doctors: 'health', dentist: 'health',
  bank: 'office', townhall: 'office', courthouse: 'office', police: 'office', pharmacy: 'retail',
  place_of_worship: 'other', parking: 'other', fuel: 'other', theatre: 'other', cinema: 'other',
}
const BY_BUILDING: Record<string, Use> = {
  office: 'office', government: 'office', civic: 'office', public: 'office',
  retail: 'retail', supermarket: 'retail', kiosk: 'retail', mall: 'retail',
  school: 'school', university: 'school', college: 'school', kindergarten: 'school',
  hotel: 'hotel', hospital: 'health', clinic: 'health',
  house: 'home', residential: 'home', apartments: 'home', detached: 'home', terrace: 'home', semidetached_house: 'home', dormitory: 'home', bungalow: 'home',
}
const SKIP = new Set(['roof', 'bridge', 'construction', 'carport', 'ruins', 'collapsed', 'no', 'demolished'])
// Specific use tags beat the building tag. An untagged commercial block downtown is most often an office, so that is the guess, and it is labeled.
export function typeOf(tags: Record<string, string | undefined>): { use: Use; guessed: boolean } {
  const b = tags.building ?? 'yes', a = tags.amenity && BY_AMENITY[tags.amenity]
  if (a) return { use: a, guessed: false }
  if (tags.healthcare) return { use: 'health', guessed: false }
  if (['hotel', 'motel', 'hostel', 'guest_house'].includes(tags.tourism ?? '')) return { use: 'hotel', guessed: false }
  if (tags.shop) return { use: 'retail', guessed: false }
  if (tags.office) return { use: 'office', guessed: false }
  if (BY_BUILDING[b]) return { use: BY_BUILDING[b], guessed: false }
  if (b === 'yes' || b === 'commercial') return { use: 'office', guessed: true }
  return { use: 'other', guessed: false } // warehouses, garages, churches, sheds: little or no cooling, not modeled
}

// ---------- Footprints ----------
type LatLon = { lat: number; lon: number }
export type OsmElement = { type: string; id: number; tags?: Record<string, string>; geometry?: LatLon[]; members?: { role: string; geometry?: LatLon[] }[] }
export type Building = { id: number; osm: string; name?: string; use: Use; guessed: boolean; ring: [number, number][]; center: [number, number]; footM2: number; levels: number; levelsGuessed: boolean; heightM: number; floorM2: number }
const LEVELS: Record<Use, number> = { office: 4, retail: 1, school: 2, hotel: 5, restaurant: 1, health: 3, home: 2, other: 1 }
const STOREY_M = 3.5

// Area in m² on a local flat projection: well under 1% off for a building.
export function ringArea(ring: [number, number][]) {
  const lat0 = (ring.reduce((s, p) => s + p[1], 0) / ring.length) * (Math.PI / 180), kx = 111320 * Math.cos(lat0), ky = 110574
  let a = 0
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * kx * ring[i + 1][1] * ky - ring[i + 1][0] * kx * ring[i][1] * ky
  return Math.abs(a) / 2
}
const positive = (v?: string) => { const n = parseFloat(v ?? ''); return n > 0 && n < 900 ? n : undefined }

export function parseBuildings(elements: OsmElement[]): Building[] {
  const out: Building[] = []
  for (const e of elements) {
    const tags = e.tags ?? {}
    if (SKIP.has(tags.building ?? '')) continue
    const { use, guessed } = typeOf(tags)
    const rings = e.type === 'relation' ? (e.members ?? []).filter((m) => m.role === 'outer').map((m) => m.geometry) : [e.geometry]
    for (const g of rings) {
      if (!g || g.length < 4 || g[0].lat !== g[g.length - 1].lat || g[0].lon !== g[g.length - 1].lon) continue // open rings need stitching; skipped
      const ring = g.map((p) => [p.lon, p.lat] as [number, number]), footM2 = ringArea(ring)
      if (footM2 < 25) continue
      const lv = positive(tags['building:levels']), h = positive(tags.height)
      const levels = lv ?? (h ? Math.max(1, Math.round(h / STOREY_M)) : LEVELS[use])
      const n = ring.length - 1
      out.push({ id: out.length, osm: `${e.type}/${e.id}`, name: tags.name, use, guessed, ring, footM2, levels, levelsGuessed: !lv && !h,
        center: [ring.slice(0, n).reduce((s, p) => s + p[0], 0) / n, ring.slice(0, n).reduce((s, p) => s + p[1], 0) / n],
        heightM: h ?? levels * STOREY_M, floorM2: footM2 * levels })
    }
  }
  return out
}

// ---------- Weather and per-type plans ----------
export type Weather = { label: string; source: 'forecast' | 'saved' | 'replay'; savedOn?: string; clock: number[]; tempC: number[]; wetBulbC: number[]; weekend: boolean[]; rows: number[][] }
export const fromHourly = (w: Hourly, label: string, source: Weather['source'], savedOn?: string): Weather =>
  ({ label, source, savedOn, clock: w.clock, tempC: w.tempC, wetBulbC: w.wetBulbC, weekend: w.weekend, rows: w.rows(0) })
export const REPLAY: Weather = { label: replayJson.label, source: 'replay', clock: replayJson.clock, tempC: replayJson.tempC, wetBulbC: replayJson.wetBulbC, weekend: replayJson.rows.map((r) => r[10] === 1), rows: replayJson.rows }

const models = {} as Record<Kind, Model>
const modelOf = (k: Kind) => (models[k] ??= { ...PROFILES[k], maxKw: PROFILES[k].maxW, trainedTempC: [], trainedWetBulbC: [], otherKwWeekday: [], otherKwWeekend: [] })
// One type's day for 1000 m² of floor: cooling electricity from its neural net, everything else from ComStock's warm-month average.
export function kindDay(k: Kind, w: Weather) {
  const p = PROFILES[k]
  return { clock: w.clock, tempC: w.tempC, co2gPerKwh: null, coolKw: w.rows.map((x) => predictKw(modelOf(k), x)), otherKw: w.clock.map((h, i) => (w.weekend[i] ? p.otherWeekend : p.otherWeekday)[h]) }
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
export const planKinds = (kinds: Kind[], w: Weather) => Object.fromEntries(kinds.map((k) => [k, planKind(k, w)])) as Partial<Record<Kind, KindPlan>>

// ---------- The district ----------
export type Action = 'freeze' | 'melt' | 'idle'
export const actionAt = (p: KindPlan | undefined, h: number): Action => {
  const d = p ? p.plan.frozen[h + 1] - p.plan.frozen[h] : 0
  return d > 0.005 ? 'freeze' : d < -0.005 ? 'melt' : 'idle'
}
export type Scanned = Building & { kind?: Kind; scale: number; peakKw: number; cutKw: number; tankKwh: number; pcmM3: number }
export type Scan = { buildings: Scanned[]; plans: Partial<Record<Kind, KindPlan>>; weather: Weather
  baseKw: number[]; planKw: number[]; basePeak: number; planPeak: number; peakClock: number; tankKwh: number; pcmM3: number; floorM2: number; modeled: number; maxHourKw: number; maxCutKw: number }
const pcm = MATERIALS.bio5
export const loadAt = (b: Scanned, p: KindPlan | undefined, h: number, planned = false) =>
  p ? ((planned ? p.plan.coolKw[h] : p.baseCoolKw[h]) + p.otherKw[h]) * b.scale : 0

export function scanDistrict(buildings: Building[], plans: Partial<Record<Kind, KindPlan>>, weather: Weather): Scan {
  const n = weather.clock.length, baseKw = Array(n).fill(0), planKw = Array(n).fill(0)
  let tankKwh = 0, floorM2 = 0, modeled = 0, maxHourKw = 0, maxCutKw = 0
  const out = buildings.map((b): Scanned => {
    const p = isKind(b.use) ? plans[b.use] : undefined
    if (!p) return { ...b, scale: 0, peakKw: 0, cutKw: 0, tankKwh: 0, pcmM3: 0 }
    const scale = b.floorM2 / A0, t = p.worth ? p.kwhPerM2 * b.floorM2 : 0, s = { ...b, kind: p.kind, scale, peakKw: p.base.peakKw * scale, cutKw: p.worth ? (p.base.peakKw - p.plan.peakKw) * scale : 0, tankKwh: t, pcmM3: (t * 3600) / pcm.latent / pcm.rho }
    for (let h = 0; h < n; h++) { const kw = loadAt(s, p, h); baseKw[h] += kw; planKw[h] += p.worth ? loadAt(s, p, h, true) : kw; maxHourKw = Math.max(maxHourKw, kw) }
    tankKwh += t; floorM2 += b.floorM2; modeled++; maxCutKw = Math.max(maxCutKw, s.cutKw)
    return s
  })
  const basePeak = Math.max(...baseKw)
  return { buildings: out, plans, weather, baseKw, planKw, basePeak, planPeak: Math.max(...planKw), peakClock: weather.clock[baseKw.indexOf(basePeak)],
    tankKwh, pcmM3: (tankKwh * 3600) / pcm.latent / pcm.rho, floorM2, modeled, maxHourKw, maxCutKw }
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
  return p.worth ? ACTION_COLOR[actionAt(p, h)] : ACTION_COLOR.idle
}

// ---------- Suggestions ----------
export type Tip = { tone: 'do' | 'info' | 'warn'; title: string; body: string }
const kindLabel = (k: Kind) => PROFILES[k].label
export const placeName = (b: Scanned) => b.name ?? `${b.guessed ? 'Untyped building' : kindLabel(b.kind ?? 'office')} · ${num(b.floorM2)} m²`
export function tips(s: Scan): Tip[] {
  const w = s.weather, out: Tip[] = [], tMax = Math.max(...w.tempC), tMin = Math.min(...w.tempC)
  const cut = s.basePeak > 0 ? (s.basePeak - s.planPeak) / s.basePeak : 0
  if (!s.modeled) return [{ tone: 'info', title: 'No commercial buildings found here', body: 'ComStock models offices, shops, schools, hotels, restaurants and clinics. Try a downtown.' }]
  if (cut < 0.03) out.push({ tone: 'warn', title: 'Skip charging tonight', body: `Tomorrow peaks at only ${tMax.toFixed(0)} °C, and a tank cuts the district peak by ${(cut * 100).toFixed(1)}%. Save it for the next heat wave.` })
  else {
    const kinds = (Object.values(s.plans) as KindPlan[]).filter((p) => p.worth).sort((a, b) => floorOf(s, b.kind) - floorOf(s, a.kind))
    const top = kinds[0], sp = top && spans(top.plan.frozen, w.clock)
    if (sp?.freeze && sp.melt) out.push({ tone: 'do', title: `Freeze ${sp.freeze}, melt ${sp.melt}`, body: `${kindLabel(top.kind)}s are ${Math.round((floorOf(s, top.kind) / s.floorM2) * 100)}% of the floor space here. Following this, the district's ${clockLabel(s.peakClock)} peak drops ${(cut * 100).toFixed(0)}%, from ${mw(s.basePeak)} to ${mw(s.planPeak)}.` })
    const big = [...s.buildings].sort((a, b) => b.cutKw - a.cutKw).slice(0, 3).filter((b) => b.cutKw > 0)
    if (big.length) out.push({ tone: 'do', title: `Start with ${big.length === 1 ? 'one building' : `these ${big.length} buildings`}`, body: big.map((b) => `${placeName(b)}: −${num(b.cutKw)} kW with a ${num(b.tankKwh)} kWh tank`).join('. ') + '.' })
    const night = w.tempC.indexOf(tMin), day = w.tempC.indexOf(tMax), ratio = copFreeze(tMin, 'bio5') / copCool(tMax)
    out.push({ tone: 'info', title: `Night air is ${(tMax - tMin).toFixed(0)} °C cooler`, body: ratio >= 1
      ? `Freezing at ${clockLabel(w.clock[night])} takes ${Math.round((1 - 1 / ratio) * 100)}% less power per kWh of cold than cooling at ${clockLabel(w.clock[day])}, so shifting saves energy too.`
      : `Freezing at ${clockLabel(w.clock[night])} uses ${Math.round((1 / ratio - 1) * 100)}% more power per kWh of cold than cooling at ${clockLabel(w.clock[day])}: you pay a little energy to move it off the peak.` })
  }
  const after = w.clock.indexOf(15)
  if (w.weekend[after] && s.plans.office && !s.plans.office.worth) out.push({ tone: 'info', title: 'Tomorrow is a weekend', body: 'Offices run light, so their busiest hour is tonight, before a tank could charge. Their tanks can rest.' })
  if (tMax > TRAINED_MAX_C) out.push({ tone: 'warn', title: 'Hotter than the models have seen', body: `Tomorrow reaches ${tMax.toFixed(1)} °C; the type models learned from weather up to ${TRAINED_MAX_C} °C. Treat the numbers as a rough guide.` })
  const guessed = s.buildings.filter((b) => b.kind && b.guessed).length, skipped = s.buildings.length - s.modeled
  if (guessed > s.modeled / 2) out.push({ tone: 'info', title: `${guessed} of ${s.modeled} buildings had no type`, body: 'OpenStreetMap leaves most downtown blocks untagged, so Meltline treats them as offices. Tagging them on openstreetmap.org sharpens this map.' })
  if (skipped) out.push({ tone: 'info', title: `${skipped} buildings shown in gray`, body: 'Homes, garages and churches are outside ComStock, which covers commercial buildings only.' })
  return out
}
const floorOf = (s: Scan, k: Kind) => s.buildings.reduce((a, b) => a + (b.kind === k ? b.floorM2 : 0), 0)
export const mw = (kw: number) => (kw >= 1000 ? `${(kw / 1000).toFixed(kw >= 10000 ? 1 : 2)} MW` : `${num(kw)} kW`)
