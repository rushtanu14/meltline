import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../src/App'
import { spans } from '../src/format'
import saved from '../proof/out/forecasts.json'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const radio = (name: string) => screen.getByRole('radio', { name })
const pickDay = (id: string) => fireEvent.change(screen.getByLabelText('Day to simulate'), { target: { value: id } })
const displayedDay = () => (screen.getByLabelText('Day to simulate') as HTMLSelectElement).selectedOptions[0].textContent
const chartLabel = () => screen.getByRole('img', { name: /Building power by hour/ }).getAttribute('aria-label')

test('schedule summaries split idle gaps, join across midnight and omit empty directions', () => {
  expect(spans([0, 0.1, 0.2, 0.2, 0.3, 0], [23, 0, 1, 2, 3])).toEqual({ freeze: '11 PM to 1 AM, 2 AM to 3 AM', melt: '3 AM to 4 AM' })
  expect(spans([0, 0, 0], [0, 1])).toEqual({ freeze: null, melt: null })
})

test('keyboard entry reaches the day picker, radios move focus and have one Tab stop', () => {
  render(<App />)
  const button = screen.getByRole('button', { name: 'Open the building lab' })
  button.focus()
  fireEvent.click(button)
  expect(document.activeElement).toBe(screen.getByLabelText('Day to simulate'))
  for (const name of ['Preview schedule', 'Schedule', 'Goal']) {
    const group = screen.getByRole('radiogroup', { name })
    const choices = within(group).getAllByRole('radio')
    const i = choices.findIndex(r => r.getAttribute('aria-checked') === 'true')
    const next = choices[(i + 1) % choices.length]
    choices[i].focus()
    fireEvent.keyDown(choices[i], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(next)
    expect(next.getAttribute('aria-checked')).toBe('true')
    expect(choices.filter(c => c.tabIndex === 0)).toEqual([next])
    fireEvent.keyDown(next, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(choices[i])
  }
})

test('a refused optimized edit retains the active plan and a later manual change preserves its prefix', () => {
  render(<App />)
  fireEvent.click(radio('Meltline'))
  const before = chartLabel()
  fireEvent.keyDown(screen.getByRole('button', { name: '9 PM, idle' }), { key: 'm' })
  expect(radio('Meltline').getAttribute('aria-checked')).toBe('true')
  expect(chartLabel()).toBe(before)
  expect(document.querySelector('.story')?.textContent).toMatch(/depleted/i)

  fireEvent.click(screen.getByRole('button', { name: 'View as table' }))
  const cells = () => Array.from(screen.getByRole('table').querySelectorAll('tbody tr'), tr => Array.from(tr.querySelectorAll('td'), td => td.textContent))
  const reference = cells().map(row => row[3])
  const lastMelt = screen.getAllByRole('button', { name: /, melt$/ }).at(-1)!
  const h = Number(lastMelt.dataset.h)
  fireEvent.keyDown(lastMelt, { key: 'i' })
  expect(radio('Your plan').getAttribute('aria-checked')).toBe('true')
  const edited = cells().map(row => row[2])
  expect(edited.slice(0, h)).toEqual(reference.slice(0, h))
  expect(edited[h]).not.toEqual(reference[h])
})

test('reset restores the original day, tank, panel, stress test, goal and schedule', () => {
  render(<App />)
  pickDay('ordinary')
  fireEvent.change(screen.getByRole('slider', { name: /Size/ }), { target: { value: '200' } })
  fireEvent.click(radio('Cut carbon'))
  fireEvent.click(screen.getByRole('checkbox', { name: /Forecast was/ }))
  fireEvent.click(radio('Naive timer'))
  fireEvent.click(screen.getByRole('button', { name: 'View as table' }))
  fireEvent.click(screen.getByRole('button', { name: 'Reset demo' }))
  expect(displayedDay()).toMatch(/record heat/)
  expect(radio('Lower peak').getAttribute('aria-checked')).toBe('true')
  expect(radio('Your plan').getAttribute('aria-checked')).toBe('true')
  expect((screen.getByRole('slider', { name: /Size/ }) as HTMLInputElement).value).toBe('800')
  expect((screen.getByRole('checkbox', { name: /Forecast was/ }) as HTMLInputElement).checked).toBe(false)
  expect(screen.getByRole('button', { name: 'View as table' })).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByLabelText('Day to simulate'))
})

test('a broken worker falls back to the local optimizer for the active inputs', async () => {
  class BrokenWorker {
    onerror?: (event: ErrorEvent) => void
    postMessage() { queueMicrotask(() => this.onerror?.(new ErrorEvent('error'))) }
    terminate() {}
  }
  vi.stubGlobal('Worker', BrokenWorker)
  render(<App />)
  fireEvent.click(radio('Meltline'))
  await waitFor(() => expect(chartLabel()).toContain('peaks at 215 kW'))
  fireEvent.change(screen.getByRole('slider', { name: /Size/ }), { target: { value: '200' } })
  await waitFor(() => expect(chartLabel()).toContain('peaks at 257 kW'))
})

test('saved weather is dated, disabled carbon is explained and skipped, and reconnect fetches current data', async () => {
  const { raw, savedOn } = saved.perth
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(savedOn + 'T12:00Z') - raw.utc_offset_seconds * 1000)
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Response.json(raw)))
  render(<App />)
  pickDay('perth')
  await waitFor(() => expect(displayedDay()).toMatch(/saved/i))
  expect(document.getElementById('act-tip')?.textContent).toMatch(/saved/i)
  expect(screen.getByText(/No grid carbon data for this city/i).closest('.scene')).toBeTruthy()
  const goal = radio('Lower peak')
  fireEvent.keyDown(goal, { key: 'ArrowLeft' })
  expect(document.activeElement).toBe(radio('Help the grid'))
  act(() => { window.dispatchEvent(new Event('online')) })
  await waitFor(() => expect(displayedDay()).toMatch(/Tomorrow in Perth/))
  await waitFor(() => expect(document.getElementById('act-tip')?.textContent).toMatch(/Tomorrow in Perth/))
  expect(screen.queryByText(/Couldn't reach the forecast/)).toBeNull()
})
