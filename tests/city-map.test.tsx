import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import CityMap from '../src/CityMap'
import { parseBuildings, planKinds, REPLAY, scanDistrict } from '../src/district'

// Exercise the map adapter with synthetic tile data, without a live tile server or GPU.
const makeMap = vi.hoisted(() => vi.fn())
vi.mock('maplibre-gl', () => ({
  Map: makeMap, NavigationControl: class {}, setWorkerUrl: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const square = (d: number) => [[-d,-d], [d,-d], [d,d], [-d,d], [-d,-d]]
const buildings = parseBuildings([{
  type: 'way', id: 32, tags: { name: 'Main office', building: 'office' },
  geometry: square(.0002).map(([lon,lat]) => ({ lon,lat })),
}])
const scan = scanDistrict(buildings, planKinds(['office'], REPLAY), REPLAY)

async function mountMap() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as WebGL2RenderingContext)
  const events = new Map<string, (event?: object) => void>()
  const canvas = document.createElement('canvas')
  const setData = vi.fn()
  const map = {
    on: (event: string, layer: string | (() => void), fn: () => void) =>
      typeof layer === 'string' ? events.set(event + ':' + layer, fn) : events.set(event, layer),
    getStyle: () => ({ layers: [{ id: 'old', 'source-layer': 'building' }, { id: 'background' }] }),
    getCanvas: () => canvas, getZoom: () => 16, getSource: () => ({ setData }),
    isStyleLoaded: () => false, isMoving: () => false, areTilesLoaded: () => true,
    addControl: vi.fn(), addSource: vi.fn(), addLayer: vi.fn(), setLayoutProperty: vi.fn(),
    setLight: vi.fn(), setFeatureState: vi.fn(), easeTo: vi.fn(), flyTo: vi.fn(), jumpTo: vi.fn(),
    querySourceFeatures: vi.fn(), off: vi.fn(), remove: vi.fn(),
  }
  makeMap.mockImplementationOnce(function () { return map })
  const props = {
    scan, mode: 'plan', height: 'real', hour: 4, selected: null, onSelect: vi.fn(),
    placeKey: 'here', center: [0,0] as [number,number], onNoGl: vi.fn(), onTiles: vi.fn(), tilesFor: null,
  } as const
  const { rerender } = render(<CityMap {...props} />)
  await waitFor(() => expect(events.has('load')).toBe(true))
  const emit = (type: string, event?: object) => act(() => events.get(type)!(event))
  return { map, canvas, setData, props, rerender, emit }
}

test('selection and hour changes reuse the geometry and going offline retains the selected building', async () => {
  const { map, canvas, setData, props, rerender, emit } = await mountMap()
  emit('load')
  expect(map.setLayoutProperty).toHaveBeenCalledWith('old', 'visibility', 'none')
  expect(canvas.getAttribute('aria-label')).toContain('colored by plan')
  const hit = { features: [{ id: 0 }], point: { x: 12, y: 4 }, preventDefault: vi.fn() }
  emit('mousemove:b', hit)
  expect(screen.getByRole('status').textContent).toContain('Main office')
  emit('mouseleave:b')
  expect(screen.queryByRole('status')).toBeNull()
  emit('click:b', hit)
  emit('click', { defaultPrevented: true })
  expect(props.onSelect).toHaveBeenCalledExactlyOnceWith(0)
  rerender(<CityMap {...props} height="peak" hour={5} selected={0} />)
  expect(setData).toHaveBeenCalledTimes(1)
  expect(map.setFeatureState).toHaveBeenLastCalledWith({ source: 'b', id: 0 }, { c: '#E2E8F0', h: expect.any(Number) })
  act(() => { window.dispatchEvent(new Event('offline')) })
  expect(map.remove).toHaveBeenCalledOnce()
  expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe('0')
})

test('tile fallback keeps courtyard holes, excludes distant polygons and ignores POIs inside a hole', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { map, props, rerender, emit } = await mountMap()
  emit('load')
  expect(map.jumpTo).toHaveBeenCalled()
  const point = (x: number, name: string) => ({
    geometry: { type: 'Point', coordinates: [x,0] }, properties: { name, class: 'shop', subclass: 'bakery' },
  })
  map.querySourceFeatures.mockReturnValueOnce([point(0, 'Outside'), point(.00008, 'Bakery')])
    .mockReturnValueOnce([
      { geometry: { type: 'MultiPolygon', coordinates: [[square(.0001), square(.00005)], [square(.1)]] }, properties: { render_height: 7 } },
      { geometry: { type: 'Polygon', coordinates: [square(.001)] }, properties: { render_height: 5 } },
    ])
  rerender(<CityMap {...props} tilesFor="here" />)
  const [key, tiles] = props.onTiles.mock.calls[0]
  expect(key).toBe('here')
  expect(tiles).toHaveLength(2)
  expect(tiles[0].tags).toEqual({ building: 'yes', height: '7', name: 'Bakery', shop: 'bakery' })
  expect(tiles[0].holes).toHaveLength(1)
  expect(tiles[1].tags).toEqual({ building: 'yes' })
})

test('missing and stale map targets cannot select an invalid building', async () => {
  const { props, emit } = await mountMap()
  emit('load')
  emit('click:b', { features: [], preventDefault: vi.fn() })
  emit('click:b', { features: [{ id: 999 }], preventDefault: vi.fn() })
  emit('mousemove:b', { features: [] })
  expect(screen.queryByRole('status')).toBeNull()
  expect(props.onSelect).not.toHaveBeenCalled()
  emit('click', { defaultPrevented: false })
  expect(props.onSelect).toHaveBeenCalledExactlyOnceWith(null)
})

test('the offline selector is available if the map style never loads', async () => {
  const { emit, props } = await mountMap()
  emit('error')
  expect(props.onNoGl).toHaveBeenCalled()
  expect(screen.getByRole('combobox')).toBeTruthy()
})
