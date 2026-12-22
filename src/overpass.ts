// Downtown centers for the city scan's presets. Keys match CITIES in live.ts, so the saved forecasts still apply.
// proof/save-cities.mjs snapshots each one's OpenStreetMap buildings into proof/out/cities/<id>.json.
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
// Overpass requires body for member refs and roles. The geom modifier includes all way coordinates.
export const overpassQuery = (lat: number, lon: number, r = RADIUS_M) =>
  `[out:json][timeout:25];(way["building"](around:${r},${lat},${lon});relation["building"]["type"="multipolygon"](around:${r},${lat},${lon}););out body geom 2500;`
