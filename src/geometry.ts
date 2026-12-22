import type { Use } from './district'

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
  const b = tags.building ?? 'yes', a = tags.amenity && Object.hasOwn(BY_AMENITY, tags.amenity) && BY_AMENITY[tags.amenity]
  if (a) return { use: a, guessed: false }
  if (tags.healthcare) return { use: 'health', guessed: false }
  if (['hotel', 'motel', 'hostel', 'guest_house'].includes(tags.tourism ?? '')) return { use: 'hotel', guessed: false }
  if (tags.shop) return { use: 'retail', guessed: false }
  if (tags.office) return { use: 'office', guessed: false }
  if (Object.hasOwn(BY_BUILDING, b)) return { use: BY_BUILDING[b], guessed: false }
  if (b === 'yes' || b === 'commercial') return { use: 'office', guessed: true }
  return { use: 'other', guessed: false } // warehouses, garages, churches, sheds: little or no cooling, not modeled
}

// ---------- Footprints ----------
type LatLon = { lat: number; lon: number }
type Ring = [number, number][]
type Member = { role: string; ref?: number; geometry?: LatLon[] }
export type OsmElement = {
  type: string; id: number; tags?: Record<string, string | undefined>
  geometry?: LatLon[]; members?: Member[]; holes?: LatLon[][]
}
export type Building = {
  id: number; osm: string; name?: string; use: Use; guessed: boolean
  ring: Ring; holes: Ring[]; center: [number, number]; footM2: number
  levels: number; levelsGuessed: boolean; heightM: number; floorM2: number
}
const LEVELS: Record<Use, number> = { office: 4, retail: 1, school: 2, hotel: 5, restaurant: 1, health: 3, home: 2, other: 1 }
export const STOREY_M = 3.5

// Use a local origin for the shoelace sum, avoiding cancellation with large absolute coordinates.
export function ringArea(ring: Ring) {
  if (ring.length < 4) return 0
  const [x, y] = ring[0], lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length
  let twiceArea = 0
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1], [c, d] = ring[i]
    twiceArea += (a - x) * (d - y) - (c - x) * (b - y)
  }
  return Math.abs(twiceArea) * 111320 * Math.cos(lat0 * Math.PI / 180) * 110574 / 2
}
const positive = (v?: string) => { const n = parseFloat(v ?? ''); return n > 0 && n < 900 ? n : undefined }
const samePoint = (a: LatLon, b: LatLon) => a.lat === b.lat && a.lon === b.lon
const validPoint = (p: LatLon) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180

// A multipolygon's ways can be reversed, unordered or split at arbitrary vertices.
// Reject incomplete rings rather than guessing the missing edge across a city block.
function stitch(members: Member[]): Ring[] | null {
  const parts: LatLon[][] = [], rings: Ring[] = []
  for (const { geometry: g } of members) {
    if (!Array.isArray(g) || g.length < 2 || !g.every(validPoint)) return null
    parts.push(g)
  }
  while (parts.length) {
    let path = parts.shift()!
    while (!samePoint(path[0], path.at(-1)!)) {
      const end = path.at(-1)!
      const i = parts.findIndex(p => samePoint(p[0], end) || samePoint(p.at(-1)!, end))
      if (i < 0) return null
      const [next] = parts.splice(i, 1)
      path = path.concat(samePoint(next[0], end) ? next.slice(1) : next.slice(0, -1).reverse())
    }
    if (path.length < 4) return null
    rings.push(path.map(p => [p.lon, p.lat]))
  }
  return rings
}

export function inside([x, y]: number[], ring: number[][]) {
  let contained = false
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1], [x2, y2] = ring[i]
    if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) contained = !contained
  }
  return contained
}

type Polygon = { ring: Ring; holes: Ring[]; footM2: number }
const outer = (m: Member) => m.role === 'outer' || m.role === ''
export function footprints(e: OsmElement): Polygon[] {
  const relation = e.type === 'relation'
  const members = Array.isArray(e.members) ? e.members : []
  const rings = stitch(relation ? members.filter(outer) : [{ role: 'outer', geometry: e.geometry }])
  const holes = stitch(relation ? members.filter(m => m.role === 'inner') : (e.holes ?? []).map(geometry => ({ role: 'inner', geometry })))
  if (!rings?.length || !holes) return []
  const polygons: Polygon[] = rings.map(ring => ({ ring, holes: [], footM2: ringArea(ring) }))
  for (const hole of holes) {
    const polygon = polygons.find(p => inside(hole[0], p.ring))
    if (!polygon) return []
    polygon.holes.push(hole)
    polygon.footM2 -= ringArea(hole)
  }
  return polygons.every(p => p.footM2 > 0) ? polygons : []
}

function building(e: OsmElement, polygon: Polygon, id: number): Building {
  const tags = e.tags ?? {}, { use, guessed } = typeOf(tags)
  const lv = positive(tags['building:levels']), h = positive(tags.height)
  const levels = lv ?? (h ? Math.max(1, Math.round(h / STOREY_M)) : LEVELS[use])
  const vertices = polygon.ring.slice(0, -1)
  const mean = (axis: 0 | 1) => vertices.reduce((sum, p) => sum + p[axis], 0) / vertices.length
  return { id, osm: `${e.type}/${e.id}`, name: tags.name, use, guessed, ...polygon,
    center: [mean(0), mean(1)], levels, levelsGuessed: !lv && !h,
    heightM: h ?? levels * STOREY_M, floorM2: polygon.footM2 * levels }
}

export function parseBuildingData(elements: OsmElement[]) {
  const buildings: Building[] = [], used = new Set<string>()
  let included = 0
  // Relations take precedence over their own separately tagged outer ways.
  // A tagged inner way may be a real building inside a courtyard and stays eligible.
  for (const relation of [true, false]) for (const e of elements) {
    if ((e.type === 'relation') !== relation || SKIP.has(e.tags?.building ?? '')) continue
    const id = `${e.type}/${e.id}`
    if (used.has(id)) continue
    const usable = footprints(e).filter(p => p.footM2 >= 25)
    if (!usable.length) continue
    for (const polygon of usable) buildings.push(building(e, polygon, buildings.length))
    used.add(id)
    if (relation) for (const member of e.members ?? []) if (outer(member) && member.ref !== undefined) used.add(`way/${member.ref}`)
    included++
  }
  return { buildings, excluded: elements.length - included }
}
export const parseBuildings = (elements: OsmElement[]) => parseBuildingData(elements).buildings
