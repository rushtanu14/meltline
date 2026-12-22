import { useEffect, useMemo, useRef, useState } from 'react'
import { fromHourly, isKind, parseBuildingData, REPLAY, type Building, type OsmElement, type Weather } from './district'
import { createPlanner, planError, type DistrictInput, type DistrictOptions, type DistrictReply, type DistrictResult } from './districtPlanner'
import { fetchHourly, savedForecast, todayForDay, weatherRows } from './live'
import { loadBuildings, type Place } from './places'

type Source = { place: Place; attempt: number }
type Coverage = Source & { buildings?: Building[]; excluded?: number; fromTiles?: boolean; tiles?: boolean; error?: string }
type Conditions = Source & { weather?: Weather; error?: string }
type Outcome = { input: DistrictInput; result?: DistrictResult; error?: string }

function parse(source: Source, elements: OsmElement[], fromTiles = false): Coverage {
  const { buildings, excluded } = parseBuildingData(elements)
  if (!buildings.length) return { ...source, error: 'No usable building footprints. Retry or choose another downtown.' }
  if (!buildings.some(b => isKind(b.use))) return { ...source, error: 'No modeled building types in this area. Try another downtown.' }
  return { ...source, buildings, excluded, fromTiles }
}

function useCoverage(near: boolean, place: Place, attempt: number, noGl: boolean) {
  const [coverage, setCoverage] = useState<Coverage>()
  const data = coverage?.place === place && coverage.attempt === attempt ? coverage : undefined
  const tiles = data?.tiles ?? false
  useEffect(() => {
    if (!near) return
    let active = true
    const source = { place, attempt }
    loadBuildings(place).then(elements => {
      if (active) setCoverage(parse(source, elements))
    }).catch(() => {
      if (!active) return
      setCoverage(place.preset ? { ...source, error: 'Building snapshot unavailable. Retry or choose a different preset.' } : { ...source, tiles: true })
    })
    return () => { active = false }
  }, [near, place, attempt])

  useEffect(() => {
    if (!tiles) return
    const failed = () => setCoverage({ place, attempt, error: 'Building data unavailable. Choose a preset or retry when connected.' })
    if (noGl) { failed(); return }
    const timeout = setTimeout(failed, 12000)
    return () => clearTimeout(timeout)
  }, [tiles, place, attempt, noGl])

  function onTiles(key: string, elements: OsmElement[]) {
    if (place.key !== key || !tiles) return
    setCoverage(current => current === data ? parse({ place, attempt }, elements, true) : current)
  }
  return { data, tilesFor: tiles ? place.key : null, onTiles }
}

// Only request weather in forecast mode. A saved forecast keeps its date
// and is retried on reconnect. A replay never waits on remote weather.
function useConditions(active: boolean, place: Place, attempt: number, retry: () => void): Pick<Conditions, "weather" | "error"> {
  const [conditions, setConditions] = useState<Conditions>()
  useEffect(() => {
    if (!active) { setConditions(undefined); return }
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined
    const source = { place, attempt }
    window.addEventListener('online', retry)
    const request = navigator.onLine ? fetchHourly(place.lat, place.lon) : Promise.reject(new Error('Offline'))
    request.then(({ w }) => {
      if (stopped) return
      setConditions({ ...source, weather: fromHourly(w, 'Tomorrow in ' + place.name, 'forecast') })
      timer = setInterval(() => { if (todayForDay(w) !== w.localDate) retry() }, 30000)
    }).catch(() => {
      if (stopped) return
      if (place.preset) {
        const s = savedForecast(place.preset)
        const w = weatherRows(s.raw, s.savedOn)
        setConditions({ ...source, weather: fromHourly(w, place.name + ' · saved ' + s.savedOn, 'saved', s.savedOn) })
      } else setConditions({ ...source, error: 'Forecast unavailable. Retry or switch to Record heat.' })
    }).catch(() => { if (!stopped) setConditions({ ...source, error: 'Saved weather unavailable. Try Record heat.' }) })
    return () => { stopped = true; clearInterval(timer); window.removeEventListener('online', retry) }
  }, [active, place, attempt, retry])
  if (!active) return { weather: REPLAY }
  return conditions?.place === place && conditions.attempt === attempt ? conditions : {}
}

function usePlanning(input: DistrictInput | null) {
  const [outcome, setOutcome] = useState<Outcome>()
  const worker = useRef<Worker | null>(null), seq = useRef(0)
  const fallback = useMemo(createPlanner, [])
  useEffect(() => () => { worker.current?.terminate(); worker.current = null }, [])
  useEffect(() => {
    if (!input) return
    const id = ++seq.current
    let finished = false
    const end = (value: Outcome) => {
      clearTimeout(timer)
      finished = true
      setOutcome(value)
    }
    const recover = () => {
      if (finished) return
      worker.current?.terminate()
      worker.current = null
      try { end({ input, result: fallback(input) }) }
      catch (error) { end({ input, error: planError(error) }) }
    }
    const timer = setTimeout(recover, 12000)
    try {
      const current = worker.current ??= new Worker(new URL('./districtWorker.ts', import.meta.url), { type: 'module' })
      current.onmessage = ({ data }: MessageEvent<DistrictReply>) => {
        if (finished || data.id !== id || worker.current !== current) return
        end('scan' in data ? { input, result: data.scan } : { input, error: data.error })
      }
      current.onerror = event => { event.preventDefault(); recover() }
      current.onmessageerror = recover
      current.postMessage({ id, ...input })
    } catch { recover() }
    return () => { finished = true; clearTimeout(timer) }
  }, [input])
  // Match all weather, geography and assumption inputs even before the effect
  // for a new request runs. Never show the last district's data in its place.
  return outcome?.input === input ? outcome : undefined
}

export function useDistrict(near: boolean, place: Place, record: boolean, noGl: boolean, options: DistrictOptions) {
  const [attempt, setAttempt] = useState(0)
  const retry = useMemo(() => () => setAttempt(n => n + 1), [])
  const { data, tilesFor, onTiles } = useCoverage(near, place, attempt, noGl)
  const { weather, error: forecastError } = useConditions(near && !record, place, attempt, retry)
  const buildings = data?.buildings
  const input = useMemo(() => weather && buildings ? { buildings, weather, options } : null, [weather, buildings, options])
  const outcome = usePlanning(input)
  const error = data?.error || forecastError || outcome?.error
  const loading = tilesFor ? 'Reading buildings from the map…' : !buildings ? 'Loading building footprints…'
    : !weather ? 'Fetching the local forecast…' : 'Planning the district…'
  return { data, tilesFor, onTiles, retry, scan: outcome?.result, error, loading, weather }
}
