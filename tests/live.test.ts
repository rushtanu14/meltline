import { expect, test } from 'vitest'
import { loadLive } from '../src/live'
import saved from '../proof/out/forecasts.json'

const fake = (body: () => unknown) => (async () => ({ json: async () => body() })) as unknown as typeof fetch

test('a good forecast gives a 9 PM to 9 PM day', async () => {
  const raw = saved.perth.raw, offset = raw.utc_offset_seconds * 1000
  const now = Date.parse(saved.perth.savedOn + 'T12:00Z') - offset // noon in Perth on the saved day
  const real = Date.now; Date.now = () => now
  try {
    const day = await loadLive('perth', fake(() => raw))
    expect(day.source).toBe('forecast')
    expect(day.clock[0]).toBe(21); expect(day.clock).toHaveLength(24)
    expect(day.coolKw.every((k) => k >= 0)).toBe(true)
  } finally { Date.now = real }
})

test.each([
  ['timeout', (async () => { throw new DOMException('timed out', 'TimeoutError') }) as unknown as typeof fetch],
  ['bad JSON', fake(() => { throw new SyntaxError('bad') })],
  ['missing values', fake(() => ({ ...saved.perth.raw, hourly: { ...saved.perth.raw.hourly, temperature_2m: saved.perth.raw.hourly.temperature_2m.map((t, i) => (i === 100 ? null : t)) } }))],
])('falls back to the saved forecast on %s', async (_, fetcher) => {
  const day = await loadLive('perth', fetcher)
  expect(day.source).toBe('saved'); expect(day.savedOn).toBe(saved.perth.savedOn); expect(day.coolKw).toHaveLength(24)
})
