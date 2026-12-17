// Runs the optimizer off the main thread. Each request carries an id so the app can drop late replies.
import { optimize, type Day, type Goal, type Tank } from './engine'

self.onmessage = (e: MessageEvent<{ id: number; day: Day; tank: Tank; maxKw: number; goal: Goal }>) => {
  const { id, day, tank, maxKw, goal } = e.data
  self.postMessage({ id, plan: optimize(day, tank, maxKw, goal) })
}
