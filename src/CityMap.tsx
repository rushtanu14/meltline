// The 3D district: OpenFreeMap's free dark basemap with every scanned building extruded and colored by MapLibre.
// Load MapLibre only when the browser has WebGL and a network connection.
import { useEffect, useRef, useState } from 'react'
import type { Map as MapLibre } from 'maplibre-gl'
import { PROFILES, actionAt, colorOf, loadAt, placeName, ringArea, type ColorMode, type OsmElement, type Scan } from './district'
import FlatMap from './FlatMap'
import { inside } from './geometry'
import { RADIUS_M } from './places'
import { clockLabel, num } from './format'
import { reducedMotion } from './motion'

export type HeightMode = 'real' | 'peak'
type Props = { scan: Scan | null; mode: ColorMode; height: HeightMode; hour: number; selected: number | null; onSelect: (id: number | null) => void; center: [number, number]; placeKey: string; onNoGl: () => void
  tilesFor: string | null; onTiles: (key: string, els: OsmElement[]) => void }
const STYLE = 'https://tiles.openfreemap.org/styles/dark'
const hasGl = () => { try { const c = document.createElement('canvas'); return !!c.getContext('webgl2') } catch { return false } }
const SELECTED = '#E2E8F0'
const heightOf = (scan: Scan, i: number, mode: HeightMode) => { const b = scan.buildings[i]; return mode === 'real' ? b.heightM : b.kind ? 3 + 3.2 * Math.sqrt(b.peakKw) : 3 }

export default function CityMap({ scan, mode, height, hour, selected, onSelect, center, placeKey, onNoGl, tilesFor, onTiles }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MapLibre | null>(null), shown = useRef<Scan | null>(null)
  const [flat, setFlat] = useState(false)
  const [ready, setReady] = useState(false), [tip, setTip] = useState<{ x: number; y: number; i: number } | null>(null)
  const pick = useRef(onSelect); pick.current = onSelect

  useEffect(() => {
    if (flat) { onNoGl(); return }
    let dead = false, loaded = false
    const fallback = () => { if (!dead) setFlat(true) }
    if (!navigator.onLine || !hasGl()) { fallback(); return }
    const timeout = window.setTimeout(fallback, 12000)
    window.addEventListener('offline', fallback)
    Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url')]).then(([ml, , worker]) => {
      if (dead || !box.current) return
      ml.setWorkerUrl(new URL(worker.default, location.href).href) // a bundled build can't find the worker next to the library, so point at it
      const m = new ml.Map({ container: box.current, style: STYLE, center, zoom: 15.4, pitch: 0, bearing: 0, maxPitch: 70, cooperativeGestures: true, attributionControl: { compact: true } }) // page scroll passes over the map; Ctrl or ⌘ + scroll zooms
      m.addControl(new ml.NavigationControl({ visualizePitch: true }), 'bottom-right')
      m.on('error', () => { if (!loaded && !m.isStyleLoaded()) fallback() })
      m.on('load', () => {
        if (dead) return
        loaded = true
        window.clearTimeout(timeout)
        for (const l of m.getStyle().layers) if ('source-layer' in l && l['source-layer'] === 'building') m.setLayoutProperty(l.id, 'visibility', 'none')
        m.setLight({ anchor: 'viewport', color: '#DBEAFE', intensity: 0.32, position: [1.3, 210, 35] })
        m.addSource('b', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addLayer({ id: 'b', type: 'fill-extrusion', source: 'b', paint: {
          'fill-extrusion-color': ['coalesce', ['feature-state', 'c'], '#2A3341'],
          'fill-extrusion-height': ['coalesce', ['feature-state', 'h'], ['get', 'h']],
          'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.94, 'fill-extrusion-vertical-gradient': true } })
        // A tile can disappear between the pointer event and the feature query.
        const buildingIndex = (id: number | string | undefined) =>
          typeof id === 'number' && shown.current?.buildings[id]?.id === id ? id : null
        m.on('click', 'b', (e) => {
          const id = buildingIndex(e.features?.[0]?.id)
          if (id === null) return
          e.preventDefault()
          pick.current(id)
        })
        m.on('click', (e) => { if (!e.defaultPrevented) pick.current(null) })
        m.on('mousemove', 'b', (e) => {
          const i = buildingIndex(e.features?.[0]?.id)
          m.getCanvas().style.cursor = i === null ? '' : 'pointer'
          setTip(i === null ? null : { x: e.point.x, y: e.point.y, i })
        })
        m.on('mouseleave', 'b', () => { m.getCanvas().style.cursor = ''; setTip(null) })
        const intro = { pitch: 58, bearing: -24, zoom: 16.1 }
        if (reducedMotion()) m.jumpTo(intro); else m.easeTo({ ...intro, duration: 2400 })
        setReady(true)
      })
      map.current = m
    }).catch(fallback)
    return () => {
      dead = true
      window.clearTimeout(timeout)
      window.removeEventListener('offline', fallback)
      map.current?.remove()
      map.current = null
    }
    // the map is made once; place and data changes are applied below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat])

  // A new place: fly there.
  useEffect(() => { const m = map.current; if (m && ready) m.flyTo({ center, zoom: 16.1, pitch: 58, bearing: -24, duration: reducedMotion() ? 0 : 2200 }) }, [placeKey, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // Overpass is down: read OpenStreetMap buildings straight out of the basemap tiles once the camera has landed.
  useEffect(() => {
    const m = map.current
    if (!m || !ready || !tilesFor) return
    const read = () => {
      window.clearTimeout(timeout)
      m.off('idle', read)
      onTiles(tilesFor, tileBuildings(m, center))
    }
    const timeout = window.setTimeout(() => { m.off('idle', read); onTiles(tilesFor, []) }, 10000)
    if (m.isMoving() || !m.areTilesLoaded()) m.once('idle', read); else read()
    return () => { window.clearTimeout(timeout); m.off('idle', read) }
  }, [tilesFor, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // The canvas is MapLibre's only focusable map element; its default label is just "Map".
  useEffect(() => {
    const m = map.current
    if (m && ready) m.getCanvas().setAttribute('aria-label', `3D map of ${scan ? scan.buildings.length + ' buildings' : 'the district'}, colored by ${mode}. Arrow keys pan, plus and minus zoom. The tables below list the same results.`)
  }, [scan, mode, ready])

  // New buildings: swap the GeoJSON. Colors and heights ride on feature state so scrubbing the hour never re-tiles.
  useEffect(() => {
    const m = map.current
    if (!m || !ready || shown.current?.buildings === scan?.buildings) return
    const src = m.getSource('b') as import('maplibre-gl').GeoJSONSource
    src.setData({ type: 'FeatureCollection', features: (scan?.buildings ?? []).map((b) => ({ type: 'Feature', id: b.id, properties: { h: b.heightM }, geometry: { type: 'Polygon', coordinates: [b.ring, ...b.holes] } })) })
    shown.current = scan
    setTip(null)
  }, [scan, ready])
  useEffect(() => {
    const m = map.current
    if (!m || !ready || !scan) return
    scan.buildings.forEach((b, i) => m.setFeatureState({ source: 'b', id: b.id }, { c: i === selected ? SELECTED : colorOf(b, scan, mode, hour), h: heightOf(scan, i, height) }))
  }, [scan, mode, height, hour, selected, ready])
  useEffect(() => { const m = map.current, b = selected !== null && scan?.buildings[selected]; if (m && b) m.easeTo({ center: b.center, zoom: Math.max(m.getZoom(), 16.6), duration: reducedMotion() ? 0 : 900 }) }, [selected]) // eslint-disable-line react-hooks/exhaustive-deps

  if (flat) return <div className="city-map">
    {scan && <FlatMap scan={scan} hour={hour} mode={mode} selected={selected} center={center} onSelect={onSelect} />}
  </div>
  const b = tip && scan?.buildings[tip.i], p = b && b.kind ? scan!.plans[b.kind] : undefined
  return (
    <div className="city-map">
      <div ref={box} className="city-canvas" />
      {b && (
        <div className="map-tip" style={{ transform: `translate(${tip!.x + 14}px, ${tip!.y + 14}px)` }} role="status">
          <b>{placeName(b)}</b>
          {p ? <span>{PROFILES[b.kind!].label}{b.guessed ? ' (guessed)' : ''} · {clockLabel(scan!.weather.clock[hour])}: {num(loadAt(b, p, hour))} → {num(loadAt(b, p, hour, b.tankKwh > 0))} kW{b.tankKwh > 0 ? ` · ${actionAt(p, hour)}` : ''}</span>
            : <span>Not modeled: outside ComStock's commercial types</span>}
        </div>
      )}
    </div>
  )
}

// OpenFreeMap's tiles carry every OpenStreetMap footprint with a render height, plus named places (POIs) with their OSM class.
// A POI inside a footprint types the building, so a café makes its building a restaurant, as the Overpass path would.
// shortcut: a building cut by a tile border comes back as two pieces; Overpass data has no such seams.
function tileBuildings(m: MapLibre, [lon0, lat0]: [number, number]): OsmElement[] {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), near = ([x, y]: number[]) => Math.hypot((x - lon0) * kx, (y - lat0) * 110574) <= RADIUS_M
  const pois = m.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' }).flatMap((f) => (f.geometry.type === 'Point' ? [{ at: f.geometry.coordinates, p: f.properties as Record<string, string> }] : []))
  const out: OsmElement[] = []
  for (const f of m.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) {
    const g = f.geometry, polygons: number[][][][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
    for (const [ring, ...holes] of polygons) {
      if (!near(ring[0])) continue
      const h = Number(f.properties.render_height), tags: Record<string, string> = { building: 'yes', ...(h > 5 && { height: String(h) }) } // 5 m is the tiles' default when OSM has no height
      // A café on the ground floor says nothing about the tower above it, so only small buildings take a POI's type and name.
      const small = ringArea(ring as [number, number][]) * Math.max(1, (h > 5 ? h : 3.5) / 3.5) < 3000, poi = small ? pois.find((q) => inside(q.at, ring) && !holes.some(hole => inside(q.at, hole))) : undefined
      if (poi) Object.assign(tags, poi.p.name && { name: poi.p.name }, poi.p.class === 'shop' ? { shop: poi.p.subclass } : poi.p.class === 'lodging' ? { tourism: 'hotel' } : { amenity: poi.p.subclass })
      const coordinates = (r: number[][]) => r.map(([lon, lat]) => ({ lat, lon }))
      out.push({ type: 'tile', id: out.length, tags, geometry: coordinates(ring), holes: holes.map(coordinates) })
    }
  }
  return out
}
