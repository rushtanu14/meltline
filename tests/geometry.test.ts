import { expect, test, vi } from 'vitest'
import { parseBuildingData, parseBuildings, ringArea, type OsmElement } from '../src/geometry'
import { loadBuildings, overpassQuery, PLACES, presetPlace, type PlaceId } from '../src/places'

const square = (x: number, y: number, size: number) =>
  [[x,y], [x+size,y], [x+size,y+size], [x,y+size], [x,y]].map(([lon, lat]) => ({ lat, lon }))
const outer = square(0, 0, .001), inner = square(.0001, .0001, .0002)
const area = (points: typeof outer) => ringArea(points.map(({ lat, lon }) => [lon, lat]))
const relation: OsmElement = {
  type: 'relation', id: 1, tags: { building: 'office', 'building:levels': '3' },
  members: [
    { role: 'outer', ref: 1, geometry: outer.slice(0, 3) },
    { role: 'inner', ref: 4, geometry: inner.slice(2).reverse() },
    { role: 'outer', ref: 3, geometry: outer.slice(3) },
    { role: 'outer', ref: 2, geometry: outer.slice(2, 4).reverse() },
    { role: 'inner', ref: 5, geometry: inner.slice(0, 3) },
  ],
}

test('stitches split outer and inner rings in either direction and subtracts the courtyard', () => {
  const [b] = parseBuildings([relation])
  expect(b.holes).toHaveLength(1)
  expect(b.ring[0]).toEqual(b.ring.at(-1))
  expect(b.footM2).toBeCloseTo(area(outer) - area(inner), 4)
  expect(b.floorM2).toBeCloseTo(3 * b.footM2)
  expect(relation.members![2].geometry).toEqual(outer.slice(3))
})

test('keeps disjoint polygons, attaches each hole only once and counts tagged outer ways only once', () => {
  const way = { type: 'way', id: 11, geometry: outer }
  const multi = { ...relation, members: [
    { role: 'outer', ref: 10, geometry: square(.004, .005, .001) },
    { role: 'outer', ref: 11, geometry: outer },
    { role: 'inner', ref: 13, geometry: inner },
  ] }
  const { buildings, excluded } = parseBuildingData([way, multi, way])
  expect(buildings).toHaveLength(2)
  expect(buildings.map(b => b.id)).toEqual([0, 1])
  expect(buildings.map(b => b.holes.length)).toEqual([0, 1])
  expect(excluded).toBe(2)
  expect(buildings.every(b => b.osm === 'relation/1')).toBe(true)
})

test('counts malformed records and never removes a usable way because its relation is broken', () => {
  const way = { type: 'way', id: 1, geometry: outer }
  const { buildings, excluded } = parseBuildingData([
    { type: 'relation', id: 3 },
    { type: 'relation', id: 4, members: [{ role:'outer', ref:1, geometry: outer }, { role:'inner' }] },
    { type: 'relation', id: 5, members: [{ role:'outer', geometry: outer.slice(1) }] },
    { type: 'way', id: 8, geometry: [{ lat: NaN, lon: 0 }, ...outer] },
    { type: 'way', id: 9, geometry: square(0, 0, 1e-6) },
    way,
  ])
  expect(excluded).toBe(5)
  expect(buildings.map(b => b.osm)).toEqual(['way/1'])
})

test('snapshots include member geometry, including the California State Capitol, without network requests', async () => {
  const offline = vi.fn(() => Promise.reject(new Error('offline')))
  for (const key of Object.keys(PLACES) as PlaceId[]) {
    const elements = await loadBuildings(presetPlace(key), offline)
    const parsed = parseBuildings(elements)
    expect(parsed.length).toBeGreaterThan(60)
    for (const e of elements.filter(e => e.type === 'relation')) {
      expect(e.members?.some(m => m.role === 'outer' && m.geometry?.length)).toBe(true)
    }
    if (key === 'sacramento') {
      const capitol = parsed.find(b => b.osm === 'relation/20084')
      expect(capitol?.name).toBe('California State Capitol')
      expect(capitol?.footM2).toBeGreaterThan(1000)
    }
  }
  expect(offline).not.toHaveBeenCalled()
})

test('requests relation members and ignores errors disguised as successful responses', async () => {
  expect(overpassQuery(1,2)).toContain('out body geom')
  const search = { key: 'test', name: 'Test', lat: 1, lon: 2 }
  const unavailable = async () => Response.json({ remark: 'overpass timeout', elements: [] })
  await expect(loadBuildings(search, unavailable)).rejects.toThrow(/OpenStreetMap/)
  const fetcher = vi.fn().mockImplementationOnce(unavailable)
    .mockImplementationOnce(async () => Response.json({ elements: [{ type: 'way', id: 10, geometry: outer }] }))
    .mockImplementation(unavailable)
  expect((await loadBuildings(search, fetcher))[0].id).toBe(10)
})
