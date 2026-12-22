// Tomorrow's forecast for the same Sacramento school, placed in another city.
import { assertSupportedDay, predictKw, type Day, type Model } from './engine'
import modelJson from '../proof/out/model.json'
import saved from '../proof/out/forecasts.json'

export const model = modelJson as Model
export const CITIES = {
  perth: { name: 'Perth', lat: -31.95, lon: 115.86 },
  'buenos-aires': { name: 'Buenos Aires', lat: -34.6, lon: -58.38 },
  singapore: { name: 'Singapore', lat: 1.35, lon: 103.82 },
  phoenix: { name: 'Phoenix', lat: 33.45, lon: -112.07 },
  sacramento: { name: 'Sacramento', lat: 38.58, lon: -121.49 },
}
export type City = keyof typeof CITIES
export type Forecast = { utc_offset_seconds: number; timezone?: string; hourly: { time: string[]; temperature_2m: (number | null)[]; wet_bulb_temperature_2m: (number | null)[]; shortwave_radiation: (number | null)[] } }

type Zone = { timezone?: string; utcOffsetSeconds?: number }
const hourMs = 3_600_000
const iso = (milliseconds: number) => new Date(milliseconds).toISOString()

// Translate timestamps with an explicit zone, never the browser's local clock.
// Old snapshots only carry their fixed offset. They cover dates outside DST.
function offsetAt(zone: string, utc: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric',
  }).formatToParts(utc)
  const read = (type: string) => Number(parts.find(p => p.type === type)?.value)
  const local = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'))
  return local - Math.floor(utc / 60000) * 60000
}
export function todayForDay({ timezone, utcOffsetSeconds = 0 }: Zone) {
  const now = Date.now()
  return iso(now + (timezone ? offsetAt(timezone, now) : utcOffsetSeconds * 1000)).slice(0, 10)
}

function standardTimeShift(f: Forecast, start: number) {
  if (!f.timezone) return 0
  const year = new Date(start).getUTCFullYear()
  const utc = start - f.utc_offset_seconds * 1000
  const current = offsetAt(f.timezone, utc)
  if (current !== f.utc_offset_seconds * 1000 || offsetAt(f.timezone, utc - 72 * hourMs) !== current ||
      offsetAt(f.timezone, utc + 24 * hourMs) !== current) {
    throw new RangeError('A clock change overlaps these hourly inputs. Choose a replay or another day.')
  }
  // The model uses standard time. January and July cover both hemispheres.
  const standard = Math.min(...[0, 6].map(m => offsetAt(f.timezone!, Date.UTC(year, m, 15))))
  const shift = current - standard
  if (shift % hourMs !== 0) throw new RangeError('This daylight saving shift needs subhourly data.')
  return shift
}

export type Hourly = Zone & {
  localDate: string; clock: number[]; modelClock: number[]; tempC: number[]; wetBulbC: number[]
  weekend: boolean[]; modelWeekend: boolean[]; rows: (add: number) => number[][]
}
const weekend = (hour: Date) => [0, 6].includes(hour.getUTCDay())

// Forecasts start at 9 PM on the city's wall clock. A missing or repeated local
// hour cannot be indexed as a regular 24-hour slab, including in the 72-hour lag.
export function weatherRows(f: Forecast, today: string): Hourly {
  const { time, temperature_2m: T, wet_bulb_temperature_2m: B, shortwave_radiation: S } = f.hourly
  const i0 = time.indexOf(today + 'T21:00')
  if (i0 < 72 || !Number.isFinite(f.utc_offset_seconds)) throw new Error('forecast window missing')
  const start = Date.parse(time[i0] + 'Z')
  const shift = standardTimeShift(f, start)
  for (let k = i0 - 72; k <= i0 + 24; k++) {
    if (time[k] !== iso(start + (k - i0) * hourMs).slice(0,16)) throw new RangeError('Missing or repeated clock hour.')
    if (![T[k], B[k], S[k]].every(Number.isFinite)) throw new Error('forecast has gaps')
  }
  const t = T as number[], b = B as number[], s = S as number[]
  const avg = (e: number, n: number, add: number) => t.slice(e - n + 1, e + 1).reduce((x, y) => x + y, 0) / n + add
  const w: Hourly = { localDate: today, timezone: f.timezone, utcOffsetSeconds: f.utc_offset_seconds,
    clock: [], modelClock: [], modelWeekend: [], tempC: [], wetBulbC: [], weekend: [], rows: () => [] }, hours: number[] = []
  for (let i = i0; i < i0 + 24; i++) {
    const e = i + 1 // weather is stamped at the end of its hour
    const wall = new Date(start + (i - i0) * hourMs), standard = new Date(wall.getTime() - shift)
    w.clock.push(wall.getUTCHours()); w.weekend.push(weekend(wall))
    w.modelClock.push(standard.getUTCHours()); w.modelWeekend.push(weekend(standard))
    w.tempC.push(t[e]); w.wetBulbC.push(b[e]); hours.push(e)
  }
  w.rows = (add) => hours.map((e, k) => {
    const a = (2 * Math.PI * w.modelClock[k]) / 24
    return [t[e] + add, avg(e, 3, add), avg(e, 24, add), avg(e, 72, add), b[e] + add / 2, s[e], Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a), +w.modelWeekend[k]]
  })
  return w
}
export function dayFromForecast(city: City, f: Forecast, today: string, source: Day['source']): Day {
  const w = weatherRows(f, today), hot = w.rows(2)
  assertSupportedDay(w)
  return { id: city, localDate: today, timezone: w.timezone, utcOffsetSeconds: w.utcOffsetSeconds,
    label: source === 'saved' ? CITIES[city].name + ' · saved ' + today : `Tomorrow in ${CITIES[city].name}`, place: CITIES[city].name, source, savedOn: source === 'saved' ? today : undefined,
    clock: w.clock, tempC: w.tempC, wetBulbC: w.wetBulbC, co2gPerKwh: null,
    coolKw: w.rows(0).map((x) => predictKw(model, x)), coolKwPlus2C: hot.map((x) => predictKw(model, x)),
    otherKw: w.modelClock.map((h, k) => (w.modelWeekend[k] ? model.otherKwWeekend : model.otherKwWeekday)[h]) }
}

// Tomorrow's hourly weather anywhere, from Open-Meteo (free, no key). Throws on a timeout, bad JSON or gaps.
export async function fetchHourly(lat: number, lon: number, fetcher: typeof fetch = fetch): Promise<{ f: Forecast; w: Hourly }> {
  const res = await fetcher(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,wet_bulb_temperature_2m,shortwave_radiation&past_days=3&forecast_days=3&timezone=auto`, { signal: AbortSignal.timeout(6000) })
  if (res.ok === false) throw new Error('Forecast service unavailable')
  const f = (await res.json()) as Forecast
  return { f, w: weatherRows(f, todayForDay({ timezone: f.timezone, utcOffsetSeconds: f.utc_offset_seconds })) }
}
export const savedForecast = (city: City) => (saved as Record<City, { savedOn: string; raw: Forecast }>)[city]
export async function loadLive(city: City, fetcher: typeof fetch = fetch): Promise<Day> {
  const { lat, lon } = CITIES[city]
  try {
    const { f, w } = await fetchHourly(lat, lon, fetcher)
    return dayFromForecast(city, f, w.localDate, 'forecast')
  } catch (error) {
    const s = savedForecast(city)
    return { ...dayFromForecast(city, s.raw, s.savedOn, 'saved'), fallbackReason: error instanceof RangeError ? error.message : undefined }
  }
}
