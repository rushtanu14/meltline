import { PLACES, OVERPASS, overpassQuery, type PlaceId } from './overpass'
import type { OsmElement } from './geometry'

export { PLACES, RADIUS_M, OVERPASS, overpassQuery, type PlaceId } from './overpass'

export type Place = { key: string; name: string; area?: string; lat: number; lon: number; preset?: PlaceId }
export const presetPlace = (id: PlaceId): Place => ({ key: id, ...PLACES[id], preset: id })

export async function loadBuildings(p: Place, fetcher: typeof fetch = fetch): Promise<OsmElement[]> {
  // Vite creates one lazy chunk per preset. The service worker saves all five for offline replay.
  if (p.preset) {
    const { default: snapshot } = await import(`../proof/out/cities/${p.preset}.json`)
    return snapshot.elements
  }
  const stop = new AbortController(), body = () => new URLSearchParams({ data: overpassQuery(p.lat, p.lon) })
  try {
    return await Promise.any(OVERPASS.map(async url => {
      const res = await fetcher(url, { method: 'POST', body: body(), signal: AbortSignal.any([stop.signal, AbortSignal.timeout(12000)]) })
      if (!res.ok) throw new Error('Building request failed')
      // Servers can return HTTP 200 with incomplete results after a timeout.
      const json = (await res.json()) as { elements?: OsmElement[]; remark?: string }
      if (json.remark || !Array.isArray(json.elements) || !json.elements.every(e => e && Number.isInteger(e.id) && (e.type === 'way' || e.type === 'relation'))) {
        throw new Error('Incomplete response from OpenStreetMap')
      }
      return json.elements
    }))
  } catch { throw new Error('The free OpenStreetMap servers are busy.') } finally { stop.abort() }
}
export type Found = { name: string; lat: number; lon: number; where: string }
export async function geocode(q: string, fetcher: typeof fetch = fetch): Promise<Found[]> {
  const res = await fetcher(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`, { signal: AbortSignal.timeout(8000) })
  const j = (await res.json()) as { results?: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }[] }
  return (j.results ?? []).map((r) => ({ name: r.name, lat: r.latitude, lon: r.longitude, where: [r.admin1, r.country].filter(Boolean).join(', ') }))
}
