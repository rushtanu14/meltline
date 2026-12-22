import { useEffect, useRef, useState } from 'react'
import { optimize, type Day, type Goal, type Plan, type Tank } from './engine'

type Inputs = { day: Day; tank: Tank }
type Plans = Partial<Record<Goal, Plan>>
type Result = Inputs & { plans?: Plans; error?: string }
type Reply = { id: number; plans?: Plans; error?: string }
const replayGoals: Goal[] = ['peak', 'grid', 'co2']
const forecastGoals: Goal[] = ['peak', 'grid']
const goalsFor = (day: Day) => day.co2gPerKwh ? replayGoals : forecastGoals

// Keep one worker alive. If the sliders move mid-solve, only solve the latest pending request.
function createPlanner(maxKw: number, publish: (result: Result) => void) {
  let worker: Worker | null = null
  let pending: Inputs | null = null
  let busy = false, disposed = false, id = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function finish(result: Result) {
    clearTimeout(timer)
    if (disposed) return
    busy = false
    publish(result)
    if (pending) run(pending)
  }

  function run(inputs: Inputs) {
    if (busy) { pending = inputs; return }
    busy = true
    pending = null
    const { day, tank } = inputs, goals = goalsFor(day), requestId = ++id
    function recover() {
      if (disposed || requestId !== id || !busy) return
      worker?.terminate()
      worker = null
      // A missing worker asset (for example, a browser just went offline)
      // must never strand the previous schedule under new inputs.
      try {
        const plans = Object.fromEntries(goals.map(g => [g, optimize(day, tank, maxKw, g)]))
        finish({ ...inputs, plans })
      } catch (err) {
        finish({ ...inputs, error: err instanceof RangeError ? err.message : 'Unable to calculate this plan.' })
      }
    }
    if (typeof Worker === 'undefined') { recover(); return }
    try {
      const active = worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      active.onerror = event => { event.preventDefault(); recover() }
      active.onmessageerror = recover
      active.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data?.id !== requestId || worker !== active || !busy) return
        if (data.error) finish({ ...inputs, error: data.error })
        else if (goals.every(g => data.plans?.[g])) finish({ ...inputs, plans: data.plans })
        else recover()
      }
      timer = setTimeout(recover, 8000)
      active.postMessage({ id: requestId, day, tank, goals, maxKw })
    } catch { recover() }
  }

  return {
    run,
    dispose() {
      disposed = true
      clearTimeout(timer)
      worker?.terminate()
    },
  }
}

export function useLabPlans(day: Day | undefined, tank: Tank, maxKw: number, replay: Day, defaultTank: Tank) {
  const planner = useRef<ReturnType<typeof createPlanner> | null>(null)
  const [heroPlans, setHeroPlans] = useState<Plans | null>(null)
  const [result, setResult] = useState<Result>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const p = createPlanner(maxKw, res => {
      setResult(res)
      if (res.day === replay && res.tank === defaultTank && res.plans) setHeroPlans(res.plans)
    })
    planner.current = p
    return () => p.dispose()
  }, [maxKw, replay, defaultTank])

  useEffect(() => {
    if (day) planner.current?.run({ day, tank })
  }, [day, tank, attempt])
  // Day and tank are immutable. A new forecast object invalidates even a same-day result.
  const match = result && result.day === day && result.tank === tank ? result : null
  return { heroPlans, plans: match?.plans, error: match?.error, retry: () => { setResult(undefined); setAttempt(a => a + 1) } }
}
