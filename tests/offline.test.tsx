import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { OfflineStatus } from '../src/OfflineStatus'
import { REPLAY } from '../src/district'
import { DEFAULT_OPTIONS } from '../src/districtPlanner'
import model from '../proof/out/model.json'
import days from '../proof/out/days.json'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function serviceWorker(controller: object | null, register: () => Promise<unknown>) {
  vi.stubEnv('PROD', true)
  vi.stubEnv('BASE_URL', '/meltline/')
  const serviceWorker = Object.assign(new EventTarget(), { controller, register })
  vi.stubGlobal('navigator', { serviceWorker })
  render(<OfflineStatus />)
  return serviceWorker
}

test('a successful registration must gain control before the app promises offline use', async () => {
  const installing = Object.assign(new EventTarget(), { state: 'installing' })
  const register = vi.fn().mockResolvedValue({ installing })
  const workers = serviceWorker(null, register)
  await act(async () => {})
  expect(register).toHaveBeenCalledWith('/meltline/sw.js', { updateViaCache: 'none' })
  expect(screen.getByRole('status').textContent).toMatch(/Saving/)
  act(() => { workers.controller = {}; workers.dispatchEvent(new Event('controllerchange')) })
  expect(screen.getByRole('status').dataset.offlineReady).toBe('true')
})

test('a failed install is visible and does not advertise a complete cache', async () => {
  const installing = Object.assign(new EventTarget(), { state: 'installing' })
  serviceWorker(null, async () => ({ installing }))
  await act(async () => {})
  act(() => { installing.state = 'redundant'; installing.dispatchEvent(new Event('statechange')) })
  expect(screen.getByRole('status').textContent).toMatch(/unavailable/)
})

test('a rejected update preserves a working release', async () => {
  serviceWorker({}, async () => { throw new Error('offline') })
  await act(async () => {})
  expect(screen.getByRole('status').dataset.offlineReady).toBe('true')
})

test('when a new worker is waiting, the UI explains how to update', async () => {
  serviceWorker({}, async () => ({ waiting: {} }))
  await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/close all/i))
})

test('worker protocols report invalid inputs and retain the right ID on the next success', async () => {
  const postMessage = vi.fn()
  const scope = { postMessage, onmessage: (_event: { data: unknown }) => {} }
  vi.stubGlobal('self', scope)
  await import('../src/worker')
  const request = { day: days[0], tank: { mat: 'bio5', thickMm: 20, capKwh: 800 }, maxKw: model.maxKw, goals: ['peak'] }
  scope.onmessage({ data: { ...request, id: 1, maxKw: 0 } })
  expect(postMessage).toHaveBeenLastCalledWith({ id: 1, error: expect.any(String) })
  scope.onmessage({ data: { ...request, id: 2 } })
  expect(postMessage.mock.lastCall?.[0].plans.peak.peakKw).toBeCloseTo(215.1, 1)
  await import('../src/districtWorker')
  const input = { buildings: [], options: DEFAULT_OPTIONS }
  scope.onmessage({ data: { ...input, id: 3, weather: { ...REPLAY, tempC: [-11] } } })
  expect(postMessage).toHaveBeenLastCalledWith({ id: 3, error: expect.stringMatching(/range/) })
  scope.onmessage({ data: { ...input, id: 4, weather: REPLAY } })
  expect(postMessage).toHaveBeenLastCalledWith({ id: 4, scan: expect.objectContaining({ modeled: 0 }) })
})
