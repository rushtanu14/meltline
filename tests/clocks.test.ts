import { test, expect, vi } from 'vitest'
import { dayFromForecast, model, savedForecast, todayForDay, weatherRows, type Forecast } from '../src/live'

function california(date: string, offset: number): Forecast {
  const f = savedForecast('sacramento').raw
  const start = Date.parse(date + 'T00:00:00Z') - 72 * 3600000
  const time = f.hourly.time.map((_, i) => new Date(start + 3600000 * i).toISOString().slice(0, 16))
  return { ...f, timezone: 'America/Los_Angeles', utc_offset_seconds: offset * 3600, hourly: { ...f.hourly, time } }
}

test('summer wall clock and the model clock straddle a weekend at different hours', () => {
  const f = california('2022-07-15', -7)
  const w = weatherRows(f, '2022-07-15')
  expect(w.clock.slice(0, 5)).toEqual([21,22,23,0,1])
  expect(w.modelClock.slice(0, 5)).toEqual([20,21,22,23,0])
  expect(w.weekend[3]).toBe(true)
  expect(w.modelWeekend[3]).toBe(false)
  expect(w.rows(0)[3][6]).toBeCloseTo(Math.sin(23 * Math.PI / 12))
  expect(w.rows(0)[3][10]).toBe(0)
  const day = dayFromForecast('sacramento', f, '2022-07-15', 'forecast')
  expect(day.otherKw[3]).toBe(model.otherKwWeekday[23])
  expect(day.otherKw[4]).toBe(model.otherKwWeekend[0])
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2022-07-16T06:59:00Z'))
  try { expect(todayForDay(day)).toBe('2022-07-15') } finally { vi.restoreAllMocks() }
})

test('winter model hours equal display hours in Sacramento', () => {
  const w = weatherRows(california('2022-01-12', -8), '2022-01-12')
  expect(w.modelClock).toEqual(w.clock)
  expect(w.modelWeekend).toEqual(w.weekend)
})

test('rejects ambiguous civil-time windows instead of silently shifting hourly loads', () => {
  for (const [date, offset] of [['2022-03-12', -8], ['2022-11-05', -7]] as const) {
    expect(() => weatherRows(california(date, offset), date)).toThrow(/clock/)
  }
  const f = california('2022-01-12', -8)
  f.hourly.time[102] = f.hourly.time[101]
  expect(() => weatherRows(f, '2022-01-12')).toThrow()
})

test('out-of-domain forecasts never reach the school planner', () => {
  const f = california('2022-01-12', -8)
  f.hourly.temperature_2m = Array(f.hourly.time.length).fill(-11)
  expect(() => dayFromForecast('sacramento', f, '2022-01-12', 'forecast')).toThrow(/range/)
})
