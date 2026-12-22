import type { KeyboardEvent } from 'react'

// One Tab stop per group, with the same keyboard controls as native radios.
export function radioKeys(event: KeyboardEvent<HTMLElement>) {
  const { key, currentTarget, target } = event
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0
  if (!step && key !== 'Home' && key !== 'End') return
  const choices = Array.from(currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]:enabled'))
  const index = choices.findIndex(choice => choice === target)
  if (index < 0) return
  event.preventDefault()
  const next = key === 'Home' ? 0 : key === 'End' ? choices.length - 1 : (index + step + choices.length) % choices.length
  choices[next].focus()
  if (next !== index) choices[next].click()
}
