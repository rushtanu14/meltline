// Runs the optimizer off the main thread, once per goal, so switching goals is instant. Each request carries an id so the app can drop late replies.
import { optimize, type Day, type Goal, type Tank } from './engine'

self.onmessage = (e: MessageEvent<{ id: number; day: Day; tank: Tank; maxKw: number; goals: Goal[] }>) => {
  const { id, day, tank, maxKw, goals } = e.data
  try {
    self.postMessage({ id, plans: Object.fromEntries(goals.map((g) => [g, optimize(day, tank, maxKw, g)])) })
  } catch (error) {
    self.postMessage({ id, error: error instanceof RangeError ? error.message : 'Unable to calculate this plan.' })
  }
}
