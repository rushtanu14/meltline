// Tomorrow's forecast for the same Sacramento school, placed in another city.
import { predictKw, type Day, type Model } from './engine'
import modelJson from '../proof/out/model.json'
import saved from '../proof/out/forecasts.json'

export const model = modelJson as Model
// None of these use daylight saving between Dec 26 and Jan 13, so clock time is standard time.
// shortcut: a city with daylight saving needs a one-hour fix to the hour-of-day features.
export const CITIES = {
  perth: { name: 'Perth', lat: -31.95, lon: 115.86 },
  'buenos-aires': { name: 'Buenos Aires', lat: -34.6, lon: -58.38 },
  singapore: { name: 'Singapore', lat: 1.35, lon: 103.82 },
  phoenix: { name: 'Phoenix', lat: 33.45, lon: -112.07 },
  sacramento: { name: 'Sacramento', lat: 38.58, lon: -121.49 },
}
export type City = keyof typeof CITIES
export type Forecast = { utc_offset_seconds: number; hourly: { time: string[]; temperature_2m: (number | null)[]; wet_bulb_temperature_2m: (number | null)[]; shortwave_radiation: (number | null)[] } }

// 9 PM "today" (in the city) to 9 PM tomorrow as the model's 11 weather features. Throws if the forecast is short or has gaps.
export type Hourly = { clock: number[]; tempC: number[]; wetBulbC: number[]; weekend: boolean[]; rows: (add: number) => number[][] }
export function weatherRows(f: Forecast, today: string): Hourly {
  const { time, temperature_2m: T, wet_bulb_temperature_2m: B, shortwave_radiation: S } = f.hourly
  const i0 = time.indexOf(today + 'T21:00')
  if (i0 < 72) throw new Error('forecast window missing')
  for (const a of [T, B, S]) for (let k = i0 - 72; k <= i0 + 24; k++) if (typeof a[k] !== 'number') throw new Error('forecast has gaps')
  const t = T as number[], b = B as number[], s = S as number[]
  const avg = (e: number, n: number, add: number) => t.slice(e - n + 1, e + 1).reduce((x, y) => x + y, 0) / n + add
  const w: Hourly = { clock: [], tempC: [], wetBulbC: [], weekend: [], rows: () => [] }, hours: number[] = []
  for (let i = i0; i < i0 + 24; i++) {
    const e = i + 1 // weather is stamped at the end of its hour
    w.clock.push(Number(time[i].slice(11, 13))); w.tempC.push(t[e]); w.wetBulbC.push(b[e]); hours.push(e)
    w.weekend.push([0, 6].includes(new Date(time[i].slice(0, 10) + 'T00:00Z').getUTCDay()))
  }
  w.rows = (add) => hours.map((e, k) => {
    const a = (2 * Math.PI * w.clock[k]) / 24
    return [t[e] + add, avg(e, 3, add), avg(e, 24, add), avg(e, 72, add), b[e] + add / 2, s[e], Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a), +w.weekend[k]]
  })
  return w
}
export function dayFromForecast(city: City, f: Forecast, today: string, source: Day['source']): Day {
  const w = weatherRows(f, today), hot = w.rows(2)
  return { id: city, label: `Tomorrow in ${CITIES[city].name}`, place: CITIES[city].name, source, savedOn: source === 'saved' ? today : undefined,
    clock: w.clock, tempC: w.tempC, wetBulbC: w.wetBulbC, co2gPerKwh: null,
    coolKw: w.rows(0).map((x) => predictKw(model, x)), coolKwPlus2C: hot.map((x) => predictKw(model, x)),
    otherKw: w.clock.map((h, k) => (w.weekend[k] ? model.otherKwWeekend : model.otherKwWeekday)[h]) }
}

const cityToday = (offsetSeconds: number) => new Date(Date.now() + offsetSeconds * 1000).toISOString().slice(0, 10)

// Never rejects: on a timeout, bad JSON or missing values it returns the forecast saved with the app.
// Tomorrow's hourly weather anywhere, from Open-Meteo (free, no key). Throws on a timeout, bad JSON or gaps.
export async function fetchHourly(lat: number, lon: number, fetcher: typeof fetch = fetch): Promise<{ f: Forecast; w: Hourly }> {
  const res = await fetcher(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,wet_bulb_temperature_2m,shortwave_radiation&past_days=3&forecast_days=3&timezone=auto`, { signal: AbortSignal.timeout(6000) })
  const f = (await res.json()) as Forecast
  return { f, w: weatherRows(f, cityToday(f.utc_offset_seconds)) }
}
export const savedForecast = (city: City) => (saved as Record<City, { savedOn: string; raw: Forecast }>)[city]
export async function loadLive(city: City, fetcher: typeof fetch = fetch): Promise<Day> {
  const { lat, lon } = CITIES[city]
  try {
    const { f } = await fetchHourly(lat, lon, fetcher)
    return dayFromForecast(city, f, cityToday(f.utc_offset_seconds), 'forecast')
  } catch {
    const s = savedForecast(city)
    return dayFromForecast(city, s.raw, s.savedOn, 'saved')
  }
}
