import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Evidence } from '../src/Evidence'
import school from '../proof/out/holdout.json'
import meter from '../proof/out/metered.json'

afterEach(cleanup)
test('summary and individual days use saved comparison runs, including ties and losses', () => {
  render(<Evidence />)
  const date = screen.getByLabelText('Window ending')
  expect(date.querySelectorAll('option')).toHaveLength(41)
  fireEvent.change(date, { target: { value: '2018-07-13' } })
  expect(screen.getByText(/temperature model did better by 11.6 kW/i)).toBeTruthy()
  fireEvent.change(date, { target: { value: '2018-06-09' } })
  expect(screen.getByText(/models tied/i)).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Experiment'), { target: { value: 'meter' } })
  expect(screen.getByLabelText('Window starting').querySelectorAll('option')).toHaveLength(30)
  expect(screen.getByText(/measured chilled water/i)).toBeTruthy()
  expect(screen.getByText(/7.4%/)).toBeTruthy()
  expect(screen.getByText('Hindsight')).toBeTruthy()
  expect(screen.getByText('Time only')).toBeTruthy()
  expect(screen.getByText(/largest gap to hindsight/i)).toBeTruthy()
  expect(screen.getByLabelText<HTMLSelectElement>('Window starting').value).toContain('2017-07-26')
  fireEvent.change(screen.getByLabelText('Window starting'), { target: { value: meter.days[13].start } })
  expect(screen.getByText(/lost to the timer by 26.1 kW/)).toBeTruthy()
  fireEvent.click(screen.getByText('Meter and forecast sources'))
  expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href')).toBe('https://creativecommons.org/licenses/by-sa/4.0/')
})

test('every saved comparison is finite, with the same meter state across consecutive windows', () => {
  expect(school).toHaveLength(41)
  for (const row of school) {
    expect(100 * (1 - row.net_kw / row.no_tank_kw)).toBeCloseTo(row.net_reduction_pct, 4)
    expect(row.perfect_load_kw).toBeLessThanOrEqual(row.no_tank_kw)
  }
  expect(meter.days.length * 24).toBe(meter.hours)
  expect(meter.days.filter(r => r.planKw < r.baselineKw)).toHaveLength(meter.lower)
  expect(meter.days.filter(r => r.planKw > r.baselineKw)).toHaveLength(meter.higher)
  expect(meter.days.filter(r => r.planKw === r.baselineKw)).toHaveLength(meter.unchanged)
  for (const day of meter.days) {
    expect(day.hindsightKw).toBeLessThanOrEqual(day.baselineKw)
    expect(day.maxTimerChargeKwThermal).toBeLessThanOrEqual(100)
    expect([day.baselineKw, day.planKw, day.timerKw, day.profileKw, day.hindsightKw].every(Number.isFinite)).toBe(true)
  }
  for (let i = 1; i < meter.days.length; i++) {
    expect(meter.days[i].planStart).toBe(meter.days[i - 1].planEnd)
    expect(meter.days[i].timerStart).toBe(meter.days[i - 1].timerEnd)
    expect(meter.days[i].profileStart).toBe(meter.days[i - 1].profileEnd)
    expect(meter.days[i].hindsightStart).toBe(meter.days[i - 1].hindsightEnd)
  }
})

test('all meter summaries can be reproduced from the bundled daily results offline', () => {
  const median = (xs: number[]) => {
    const sorted = xs.toSorted((a, b) => a - b)
    const i = Math.floor(xs.length / 2)
    return xs.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2
  }
  for (const [key, expected] of [
    ['planKw', meter.medianCutPct], ['timerKw', meter.medianTimerCutPct],
    ['profileKw', meter.medianProfileCutPct], ['hindsightKw', meter.medianHindsightCutPct],
  ] as const) {
    const cuts = meter.days.map(d => 100 * (1 - d[key] / d.baselineKw))
    expect(median(cuts)).toBeCloseTo(expected, 3)
  }
  expect(median(meter.days.map(d => d.planKw - d.hindsightKw))).toBeCloseTo(meter.medianGapKw, 3)
  expect(Math.max(0, ...meter.days.map(d => d.planKw - d.baselineKw))).toBeCloseTo(meter.worstIncreaseKw, 3)
})
