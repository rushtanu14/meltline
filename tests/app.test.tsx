import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import App from '../src/App'

afterEach(cleanup)

test('presets, painting and goals: the KPIs, callout and story follow', async () => {
  const { container } = render(<App />)
  const kpi = (cls: string) => container.querySelector(`.kpi.${cls} .kpi-value`)!.textContent
  expect(screen.getByText(/Sept 6, 2022 · Sacramento school · 282 kW uncontrolled peak/)).toBeTruthy()
  expect(kpi('peak')).toBe('282 kW')

  fireEvent.click(screen.getByRole('radio', { name: 'Test naive timer' }))
  await waitFor(() => expect(kpi('peak')).toBe('286 kW'))
  expect(screen.getByRole('note').textContent).toMatch(/Rebound peak · 286 kW.*Freezing at 9 PM/)
  expect(screen.getByText(/Freezing at 9 PM made a new peak/)).toBeTruthy()
  expect(screen.getByRole('button', { name: /4 AM, freeze\. Tank already full/ })).toBeTruthy() // the trimmed-hour reason

  fireEvent.keyDown(screen.getByRole('button', { name: '9 PM, freeze' }), { key: 'i' }) // editing the timer makes it your plan
  expect(screen.getByRole('radio', { name: 'Your manual plan' }).getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole('button', { name: '9 PM, idle' })).toBeTruthy()

  fireEvent.click(screen.getByRole('radio', { name: 'Apply Meltline optimal' }))
  await waitFor(() => expect(kpi('peak')).toBe('215 kW'))
  expect(screen.getByText(/Peak down 67 kW/)).toBeTruthy()
  expect(kpi('delta')).toBe('−24%')
  expect(screen.getByRole('radio', { name: /^Minimize building peak/ }).textContent).toContain('−24% to 215 kW')

  fireEvent.click(screen.getByRole('radio', { name: /^Help the grid/ }))
  await waitFor(() => expect(container.querySelector('.kpi.delta')!.textContent).toContain('4–9 PM peak 269 → 151 kW'))
  expect(kpi('delta')).toBe('−44%')
}, 20000)

test('melting an empty tank is refused with a reason', () => {
  render(<App />)
  fireEvent.keyDown(screen.getByRole('button', { name: '9 PM, idle' }), { key: 'm' })
  expect(screen.getByRole('button', { name: '9 PM, melt. Tank depleted — freeze overnight first' })).toBeTruthy()
})
