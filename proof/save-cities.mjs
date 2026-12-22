// Run with Node 24. Existing snapshots are checked locally unless --fresh is set.
import fs from 'node:fs'
import { OVERPASS, PLACES, overpassQuery } from '../src/overpass.ts'
import { footprints, parseBuildingData } from '../src/geometry.ts'

const dir = new URL('./out/cities/', import.meta.url)
const check = process.argv.includes('--check')
if (check && process.argv.includes('--fresh')) throw new Error('Use --check or --fresh separately')
if (!check) fs.mkdirSync(dir, { recursive: true })
const KEEP = new Set(['building', 'building:levels', 'height', 'name', 'amenity', 'shop', 'office', 'tourism', 'healthcare'])
const slim = (points) => points.map(({ lat, lon }) => ({ lat, lon }))
const compact = (e) => ({
  type: e.type, id: e.id, tags: Object.fromEntries(Object.entries(e.tags ?? {}).filter(([k]) => KEEP.has(k))),
  ...(e.geometry && { geometry: slim(e.geometry) }),
  ...(e.members && { members: e.members.filter(m => m.type === 'way' && ['outer', 'inner', ''].includes(m.role))
    .map(m => ({ role: m.role || 'outer', ref: m.ref, geometry: slim(m.geometry) })) }),
})

function validate(id, { elements }) {
  if (!Array.isArray(elements) || !elements.length || elements.length >= 2500) throw new Error('Empty or truncated city response')
  const relations = elements.filter(e => e.type === 'relation')
  for (const e of relations) {
    if (!e.members?.length || !e.members.every(m => Number.isInteger(m.ref)) || !footprints(e).length) {
      throw new Error('Incomplete geometry for relation ' + e.id)
    }
  }
  const { buildings, excluded } = parseBuildingData(elements)
  if (!buildings.length) throw new Error('No usable buildings in ' + id)
  if (id === 'sacramento' && !buildings.some(b => b.osm === 'relation/20084')) throw new Error('Capitol missing from Sacramento')
  console.log(id.padEnd(13), buildings.length, 'footprints,', relations.length, 'relations,', excluded, 'source records skipped or merged')
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function download(id, p) {
  // Avoid replacing a valid snapshot with an HTML error or incomplete JSON response.
  for (const delay of [1000, 4000, 16000]) for (const url of OVERPASS) {
    try {
      const res = await fetch(url, {
        method: 'POST', body: new URLSearchParams({ data: overpassQuery(p.lat, p.lon) }),
        headers: { 'User-Agent': 'meltline-city-snapshot' }, signal: AbortSignal.timeout(45000),
      })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const raw = await res.json()
      if (raw.remark) throw new Error('Overpass returned partial results')
      const snapshot = { savedOn: new Date().toISOString().slice(0, 10), elements: raw.elements.map(compact) }
      validate(id, snapshot)
      return snapshot
    } catch (e) { console.warn(url, e.message.slice(0, 100)) }
    await wait(delay)
  }
  throw new Error('No complete snapshot for ' + id + '. The previous snapshot was preserved.')
}

const updates = new Map()
for (const [id, p] of Object.entries(PLACES)) {
  const file = new URL(id + '.json', dir)
  if (check || (!process.argv.includes('--fresh') && fs.existsSync(file))) {
    validate(id, JSON.parse(fs.readFileSync(file)))
  } else {
    updates.set(file, await download(id, p))
    await wait(2000)
  }
}
// Wait for every preset to validate before writing any files.
for (const [file, snapshot] of updates) {
  const temp = new URL(file.href + '.tmp')
  fs.writeFileSync(temp, JSON.stringify(snapshot))
  fs.renameSync(temp, file)
}
