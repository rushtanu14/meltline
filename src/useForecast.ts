import { useEffect, useState } from 'react'
import type { Day } from './engine'
import { loadLive, todayForDay, type City } from './live'

type Snapshot = { city: City; revision: number; day?: Day; error?: string }

// Keep only the selected city's forecast. Returning to a city, reconnecting or
// crossing local midnight all request a new day and invalidate its plan.
export function useForecast(city: City | null) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(r => r + 1)
  useEffect(() => {
    if (!city) { setSnapshot(undefined); return }
    let stopped = false
    let clock: ReturnType<typeof setInterval> | undefined
    let current: Day | undefined
    let localDate = ''
    function checkDate() {
      if (current && localDate !== todayForDay(current)) refresh()
    }
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', checkDate)
    loadLive(city).then(day => {
      if (stopped) return
      current = day
      localDate = day.source === 'forecast' && day.localDate ? day.localDate : todayForDay(day)
      setSnapshot({ city, revision, day })
      clock = setInterval(checkDate, 30_000)
    }).catch(() => {
      if (!stopped) setSnapshot({ city, revision, error: 'No usable forecast. Retry or choose a replay.' })
    })
    return () => {
      stopped = true
      clearInterval(clock)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', checkDate)
    }
  }, [city, revision])
  const match = snapshot?.city === city && snapshot.revision === revision ? snapshot : undefined
  return { day: match?.day, error: match?.error, refresh }
}
