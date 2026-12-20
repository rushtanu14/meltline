// node proof/save-cities.mjs -> public/cities/<id>.json: OpenStreetMap buildings around each preset downtown, so presets load fast and offline.
import fs from 'node:fs'
import { OVERPASS, PLACES, overpassQuery } from '../src/places.ts'

const dir = new URL('../public/cities/', import.meta.url)
fs.mkdirSync(dir, { recursive: true })
const r5 = (v) => Math.round(v * 1e5) / 1e5
const slim = (g) => g.map(({ lat, lon }) => ({ lat: r5(lat), lon: r5(lon) }))
const KEEP = new Set(['building', 'building:levels', 'height', 'name', 'amenity', 'shop', 'office', 'tourism', 'healthcare'])

for (const [id, p] of Object.entries(PLACES)) {
  if (fs.existsSync(new URL(id + '.json', dir)) && !process.argv.includes('--fresh')) { console.log(id, 'kept'); continue }
  let json
  // The free servers are often at capacity: retry with backoff, as they ask.
  for (let wait = 5; !json && wait <= 160; wait *= 2) for (const url of OVERPASS) {
    try {
      const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: overpassQuery(p.lat, p.lon) }), headers: { 'User-Agent': 'meltline-city-snapshot' }, signal: AbortSignal.timeout(60000) })
      if (res.ok) { json = await res.json(); break }
      console.warn(url, res.status)
    } catch (e) { console.warn(url, e.message.slice(0, 80)) }
    if (!json) await new Promise((r) => setTimeout(r, wait * 1000 / OVERPASS.length))
  }
  if (!json) throw new Error('every Overpass server failed for ' + id)
  const elements = json.elements.map((e) => ({
    type: e.type, id: e.id, tags: Object.fromEntries(Object.entries(e.tags ?? {}).filter(([k]) => KEEP.has(k))),
    ...(e.geometry && { geometry: slim(e.geometry) }),
    ...(e.members && { members: e.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => ({ role: m.role, geometry: slim(m.geometry) })) }),
  }))
  const file = new URL(id + '.json', dir)
  fs.writeFileSync(file, JSON.stringify({ savedOn: new Date().toISOString().slice(0, 10), elements }))
  console.log(id.padEnd(13), String(elements.length).padStart(4), 'buildings', Math.round(fs.statSync(file).size / 1024), 'KB')
  await new Promise((r) => setTimeout(r, 2000)) // be gentle with the free servers
}
