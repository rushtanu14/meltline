import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import CityMap from '../src/CityMap'
import { REPLAY, parseBuildings, planKinds, scanDistrict } from '../src/district'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('an offline district remains selectable by mouse and keyboard, with courtyard cutouts', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const square = (d: number) => [[-d,-d], [d,-d], [d,d], [-d,d], [-d,-d]].map(([lat,lon]) => ({ lat, lon }))
  const [building] = parseBuildings([{
    type: 'relation', id: 101, tags: { name: 'Courtyard', building: 'office' },
    members: [{ role: 'outer', geometry: square(.001) }, { role: 'inner', geometry: square(.0004) }],
  }])
  const scan = scanDistrict([building], planKinds(['office'], REPLAY), REPLAY)
  const onSelect = vi.fn(), onNoGl = vi.fn()
  const props = { selected: null, onSelect, onNoGl, placeKey: 'here', tilesFor: null, onTiles: vi.fn() }
  const { container } = render(<CityMap {...props} scan={scan} mode="plan" height="real" hour={4} center={[0,0]} />)
  expect(onNoGl).toHaveBeenCalled()
  const picker = screen.getByRole('combobox', { name: 'Select a building' })
  fireEvent.change(picker, { target: { value: '0' } })
  expect(onSelect).toHaveBeenCalledWith(0)
  fireEvent.change(picker, { target: { value: '' } })
  expect(onSelect).toHaveBeenCalledWith(null)
  const path = container.querySelector('path')!
  expect(path.getAttribute('d')?.match(/M/g)).toHaveLength(2)
  fireEvent.click(path)
  expect(onSelect).toHaveBeenLastCalledWith(0)
})
