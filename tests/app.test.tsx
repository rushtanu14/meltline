import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import App from '../src/App'

test('shows the headline', () => {
  render(<App />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Beat the hottest day on the grid.')
})
