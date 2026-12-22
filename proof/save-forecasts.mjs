// node proof/save-forecasts.mjs -> out/forecasts.json, the offline fallback for live mode
import fs from 'node:fs'
const CITIES = { perth: [-31.95, 115.86], 'buenos-aires': [-34.6, -58.38], singapore: [1.35, 103.82], phoenix: [33.45, -112.07], sacramento: [38.58, -121.49] }
const out = {}
for (const [id, [lat, lon]] of Object.entries(CITIES)) {
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,wet_bulb_temperature_2m,shortwave_radiation&past_days=3&forecast_days=3&timezone=auto`)
  const raw = await res.json()
  out[id] = { savedOn: new Date(Date.now() + raw.utc_offset_seconds * 1000).toISOString().slice(0, 10), raw: { timezone: raw.timezone, utc_offset_seconds: raw.utc_offset_seconds, hourly: raw.hourly } }
}
fs.writeFileSync(new URL('./out/forecasts.json', import.meta.url), JSON.stringify(out))
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.savedOn} ${v.raw.hourly.time.length}h`).join('\n'))
