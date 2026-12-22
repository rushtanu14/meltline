import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import CityScan from '../src/CityScan'
import { REPLAY } from '../src/district'
import { createPlanner, type DistrictRequest } from '../src/districtPlanner'
import { loadBuildings } from '../src/places'
import { fetchHourly } from '../src/live'

vi.mock('../src/places', async importOriginal => {
  const original = await importOriginal<typeof import('../src/places')>()
  return { ...original, loadBuildings: vi.fn() }
})
vi.mock('../src/live', async importOriginal => {
  const original = await importOriginal<typeof import('../src/live')>()
  return { ...original, fetchHourly: vi.fn() }
})
vi.mock('../src/CityMap', () => ({ default: () => null }))

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks() })
const buildings = [{ type: 'way', id: 1, tags: { building: 'yes' }, geometry: [
  { lat: 10, lon: 10 }, { lat: 10.001, lon: 10 }, { lat: 10.001, lon: 10.001 },
  { lat: 10, lon: 10.001 }, { lat: 10, lon: 10 },
] }]

function launch() {
  vi.stubGlobal('IntersectionObserver', class {
    callback: (events: { isIntersecting: boolean }[]) => void
    constructor(callback: (events: { isIntersecting: boolean }[]) => void) { this.callback = callback }
    observe() { this.callback([{ isIntersecting: true }]) }
    disconnect() {}
  })
  render(<CityScan />)
}
test('empty geometry is explicit, has retry, and never shows a fake 0% result', async () => {
  vi.mocked(loadBuildings).mockResolvedValueOnce([]).mockResolvedValueOnce(buildings)
  launch()
  const retry = await screen.findByRole('button', { name: 'Retry district' })
  expect(screen.queryByLabelText('District results')).toBeNull()
  expect(screen.queryByLabelText('Hour of the day')).toBeNull()
  fireEvent.click(retry)
  expect(await screen.findByLabelText('District results')).toBeTruthy()
})

test('weather results never overwrite a newer replay, and scenario controls respect budget and reset', async () => {
  vi.mocked(loadBuildings).mockResolvedValue(buildings)
  const jobs: { data: DistrictRequest; respond: () => void }[] = []
  const run = createPlanner()
  vi.stubGlobal('Worker', class {
    onmessage?: (event: MessageEvent) => void
    terminate() {}
    postMessage(data: DistrictRequest) {
      jobs.push({ data, respond: () => this.onmessage?.(new MessageEvent('message', { data: { id: data.id, scan: run(data) } })) })
    }
  })
  vi.mocked(fetchHourly).mockRejectedValue(new Error('offline'))
  launch()
  await waitFor(() => expect(jobs).toHaveLength(1))
  fireEvent.click(screen.getByRole('radio', { name: 'Tomorrow' }))
  await waitFor(() => expect(jobs).toHaveLength(2))
  expect(jobs[1].data.weather.source).toBe('saved')
  fireEvent.click(screen.getByRole('radio', { name: 'Record heat' }))
  await waitFor(() => expect(jobs).toHaveLength(3))
  expect(jobs[2].data.weather).toBe(REPLAY)
  jobs[2].respond()
  jobs[1].respond()
  await screen.findByLabelText('District results')
  expect(document.querySelector('.wx-note')?.textContent).toMatch(/record day/i)
  fireEvent.change(screen.getByLabelText('Untyped buildings'), { target: { value: 'retail' } })
  fireEvent.change(screen.getByLabelText('Estimated floors'), { target: { value: '0.5' } })
  fireEvent.change(screen.getByLabelText('Storage limit (MWh)'), { target: { value: '0.1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Recalculate district' }))
  await waitFor(() => expect(jobs).toHaveLength(4))
  expect(jobs[3].data.options).toEqual({ assumedType: 'retail', floorFactor: 0.5, budgetKwh: 100 })
  jobs[3].respond()
  await screen.findByLabelText('District results')
  expect(document.querySelector('.allocation-comparison')?.textContent).toMatch(/Largest first/)
  fireEvent.click(screen.getByRole('button', { name: 'Reset estimates' }))
  await waitFor(() => expect(jobs).toHaveLength(5))
  expect(jobs[4].data.options).toEqual({ assumedType: 'office', floorFactor: 1, budgetKwh: null })
})

test('offline mode identifies bundled weather before and after selection', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  try {
    vi.mocked(loadBuildings).mockResolvedValue(buildings)
    vi.mocked(fetchHourly).mockRejectedValue(new Error('offline'))
    launch()
    await screen.findByLabelText('District results')
    fireEvent.click(screen.getByRole('radio', { name: 'Saved forecast' }))
    await waitFor(() => expect(document.querySelector('.wx-note')?.textContent).toMatch(/Sacramento · saved \d{4}-\d{2}-\d{2}/))
    expect(screen.getByRole('button', { name: 'Refresh district forecast' })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'Tomorrow' })).toBeNull()
  } finally { online.mockRestore() }
})

test('the district worker returns one reply per request and a serializable error outside the domain', async () => {
  const send = vi.fn()
  const worker = { onmessage: null as null | ((message: MessageEvent) => void), postMessage: send }
  vi.stubGlobal('self', worker)
  await import('../src/districtWorker')
  const { parseBuildings } = await import('../src/district')
  const input = { buildings: parseBuildings(buildings), options: { assumedType: 'office', floorFactor: 1, budgetKwh: null } }
  worker.onmessage!(new MessageEvent('message', { data: { ...input, id: 1, weather: { ...REPLAY, tempC: [-11] } } }))
  worker.onmessage!(new MessageEvent('message', { data: { ...input, id: 2, weather: REPLAY } }))
  expect(send.mock.calls[0][0]).toMatchObject({ id: 1, error: expect.stringMatching(/range/) })
  expect(send.mock.calls[1][0]).toMatchObject({ id: 2, scan: { modeled: 1 } })
})

test('a district worker load error recovers, and keyboard map controls, hour and site details stay usable', async () => {
  vi.mocked(loadBuildings).mockResolvedValue(buildings)
  const terminate = vi.fn()
  vi.stubGlobal('Worker', class {
    terminate = terminate
    onerror?: (e: ErrorEvent) => void
    postMessage() { this.onerror?.(new ErrorEvent('error')) }
  })
  launch()
  await screen.findByLabelText('District results')
  expect(terminate).toHaveBeenCalledOnce()
  const right = (name: string) => fireEvent.keyDown(screen.getByRole('radio', { name }), { key: 'ArrowRight' })
  right('Plan')
  expect(screen.getByRole('radio', { name: 'Load' }).getAttribute('aria-checked')).toBe('true')
  right('Load')
  right('Savings')
  expect(screen.getByRole('radio', { name: 'Type' }).tabIndex).toBe(0)
  right('Real height')
  expect(screen.getByRole('radio', { name: 'Peak kW' }).tabIndex).toBe(0)
  fireEvent.click(screen.getByRole('button', { name: 'Play the day' }))
  fireEvent.change(screen.getByRole('slider', { name: 'Hour of the day' }), { target: { value: '0' } })
  expect(screen.getByRole('button', { name: 'Play the day' })).toBeTruthy()
  expect(document.querySelector('.day-top')?.textContent).toContain('9 PM')
  const stage = document.querySelector('.city-stage') as HTMLElement
  stage.scrollIntoView = vi.fn()
  fireEvent.click(document.querySelector('.wins button')!)
  expect(screen.getByRole('img', { name: /Load over the day/ })).toBeTruthy()
  expect(document.querySelector('.bcard')?.textContent).toContain('tank')
  fireEvent.change(screen.getByLabelText('Storage limit (MWh)'), { target: { value: '0' } })
  fireEvent.click(screen.getByRole('button', { name: 'Recalculate district' }))
  expect(await screen.findByText(/site was not selected/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close building details' }))
  expect(screen.queryByRole('img', { name: /Load over the day/ })).toBeNull()
})

test('unsupported cold weather displays a retry message without a result, and the next valid forecast works', async () => {
  const { savedForecast, weatherRows } = await import('../src/live')
  const { raw: f, savedOn } = savedForecast('sacramento')
  const w = weatherRows(f, savedOn)
  vi.mocked(loadBuildings).mockResolvedValue(buildings)
  vi.mocked(fetchHourly).mockResolvedValueOnce({ f, w: { ...w, tempC: w.tempC.map(() => -11) } }).mockResolvedValue({ f, w })
  launch()
  await screen.findByLabelText('District results')
  fireEvent.click(screen.getByRole('radio', { name: 'Tomorrow' }))
  const retry = await screen.findByRole('button', { name: 'Retry district' })
  expect(document.querySelector('.city-status')?.textContent).toMatch(/range/)
  expect(screen.queryByLabelText('District results')).toBeNull()
  fireEvent.click(retry)
  await screen.findByLabelText('District results')
  expect(document.querySelector('.wx-note')?.textContent).toContain('Tomorrow in Sacramento')
  expect(document.querySelector('.tips')?.textContent).toContain('Skip charging')
})

test('selecting a preset invalidates an older search failure and hides stale search status', async () => {
  vi.mocked(loadBuildings).mockResolvedValue(buildings)
  let fail!: (reason: Error) => void
  vi.stubGlobal('fetch', vi.fn(() => new Promise((_resolve, reject) => { fail = reject })))
  launch()
  await screen.findByLabelText('District results')
  const field = screen.getByLabelText('Search a city')
  fireEvent.change(field, { target: { value: 'Oslo' } })
  fireEvent.submit(screen.getByRole('search'))
  fireEvent.click(screen.getByRole('button', { name: 'Singapore' }))
  fail(new Error('Stale error'))
  await screen.findByLabelText('District results')
  expect(document.querySelector('.find-msg')).toBeNull()
  expect(document.querySelector('.found')).toBeNull()
})

test('a forecast retry preserves the applied budget and assumptions in the form', async () => {
  vi.mocked(loadBuildings).mockResolvedValue(buildings)
  vi.mocked(fetchHourly).mockRejectedValue(new Error('offline'))
  launch()
  await screen.findByLabelText('District results')
  fireEvent.change(screen.getByLabelText('Untyped buildings'), { target: { value: 'hotel' } })
  fireEvent.change(screen.getByLabelText('Estimated floors'), { target: { value: '1.5' } })
  fireEvent.change(screen.getByLabelText('Storage limit (MWh)'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Recalculate district' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Tomorrow' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Refresh district forecast' }))
  await screen.findByLabelText('District results')
  expect((screen.getByLabelText('Untyped buildings') as HTMLSelectElement).value).toBe('hotel')
  expect((screen.getByLabelText('Estimated floors') as HTMLSelectElement).value).toBe('1.5')
  expect((screen.getByLabelText('Storage limit (MWh)') as HTMLInputElement).value).toBe('1')
})
