import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'
import App from '../src/App'

test('paint, reveal, change goal: the scores follow', async () => {
  const { container } = render(<App />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Beat the hottest day on the grid.')
  const value = (cls: string) => container.querySelector(`.figure.${cls} .fig-value`)!.textContent
  expect(value('none')).toBe('282 kW')
  expect(value('yours')).toBe('–')

  fireEvent.click(screen.getByRole('button', { name: 'Try the usual timer' }))
  expect(value('yours')).toBe('286 kW')
  expect(screen.getByText(/Freezing at 9 PM made a new peak/)).toBeTruthy()
  fireEvent.keyDown(screen.getByRole('button', { name: '9 PM, freeze' }), { key: 'r' }) // keyboard paint: rest at 9 PM
  expect(screen.getByRole('button', { name: '9 PM, rest' })).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: "Show Meltline's plan" }))
  await waitFor(() => expect(value('best')).toBe('215 kW'))
  expect(screen.getByText(/Peak down 67 kW/)).toBeTruthy()

  fireEvent.click(screen.getByRole('radio', { name: 'Help the grid' }))
  await waitFor(() => expect(value('best')).toBe('151 kW'))
  expect(value('none')).toBe('269 kW')
}, 20000)
