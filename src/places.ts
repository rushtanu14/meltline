// Downtown centers for the city scan's presets. Keys match CITIES in live.ts, so the saved forecasts still apply.
// proof/save-cities.mjs snapshots each one's OpenStreetMap buildings into public/cities/<id>.json.
export const PLACES = {
  sacramento: { name: 'Sacramento', area: 'Downtown', lat: 38.5776, lon: -121.4936 },
  perth: { name: 'Perth', area: 'CBD', lat: -31.9535, lon: 115.859 },
  'buenos-aires': { name: 'Buenos Aires', area: 'Microcentro', lat: -34.6037, lon: -58.3816 },
  singapore: { name: 'Singapore', area: 'Raffles Place', lat: 1.2834, lon: 103.851 },
  phoenix: { name: 'Phoenix', area: 'Downtown', lat: 33.4484, lon: -112.074 },
} as const
export type PlaceId = keyof typeof PLACES
export const RADIUS_M = 450
// Free public Overpass servers, tried in order.
export const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
// shortcut: multipolygon buildings keep only outer rings that are already closed ways; stitching split rings would add the rest.
export const overpassQuery = (lat: number, lon: number, r = RADIUS_M) =>
  `[out:json][timeout:25];(way["building"](around:${r},${lat},${lon});relation["building"]["type"="multipolygon"](around:${r},${lat},${lon}););out tags geom 2500;`

export type Place = { key: string; name: string; area?: string; lat: number; lon: number; preset?: PlaceId }
export const presetPlace = (id: PlaceId): Place => ({ key: id, ...PLACES[id], preset: id })
type Elements = { elements: import('./district').OsmElement[] }
// Presets read the snapshot shipped with the site; anywhere else asks every free Overpass server at once and takes the first real answer.
// Busy servers often answer 200 with an XML error page, so only parsed JSON counts.
export async function loadBuildings(p: Place, fetcher: typeof fetch = fetch): Promise<Elements['elements']> {
  if (p.preset) return ((await (await fetcher(`${import.meta.env.BASE_URL}cities/${p.preset}.json`)).json()) as Elements).elements
  const stop = new AbortController(), body = () => new URLSearchParams({ data: overpassQuery(p.lat, p.lon) })
  try {
    return await Promise.any(OVERPASS.map(async (url) => ((await (await fetcher(url, { method: 'POST', body: body(), signal: AbortSignal.any([stop.signal, AbortSignal.timeout(12000)]) })).json()) as Elements).elements))
  } catch { throw new Error('The free OpenStreetMap servers are busy.') } finally { stop.abort() }
}
export type Found = { name: string; lat: number; lon: number; where: string }
export async function geocode(q: string, fetcher: typeof fetch = fetch): Promise<Found[]> {
  const res = await fetcher(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`, { signal: AbortSignal.timeout(8000) })
  const j = (await res.json()) as { results?: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }[] }
  return (j.results ?? []).map((r) => ({ name: r.name, lat: r.latitude, lon: r.longitude, where: [r.admin1, r.country].filter(Boolean).join(', ') }))
}
