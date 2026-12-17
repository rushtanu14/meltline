import { useEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { followMarks, followPlan, hotter, isEvening, MATERIALS, optimize, score, type Day, type Goal, type Mark, type Material, type Plan, type Score, type Tank } from './engine'
import { CITIES, loadLive, model, type City } from './live'
import daysJson from '../proof/out/days.json'
import { DayChart, type Line } from './DayChart'
import { Painter } from './Painter'
import { TankView } from './Tank'
import { Trust } from './Trust'
import { Scan } from './Scan'
import { clockLabel, num } from './format'

const REPLAY = daysJson as Day[], MAX = model.maxKw, EMPTY: Mark[] = Array(24).fill(0)
const METRIC = {
  peak: { key: 'peakKw', unit: 'kW', name: 'peak', button: 'Lower my peak' },
  grid: { key: 'eveningKw', unit: 'kW', name: '4 to 9 PM peak', button: 'Help the grid' },
  co2: { key: 'co2Kg', unit: 'kg CO₂', name: 'carbon', button: 'Cut carbon' },
} as const
const isCity = (id: string): id is City => id in CITIES
const ic = (d: string) => <svg className="ic" viewBox="0 0 16 16" aria-hidden="true"><path d={d} /></svg>
const ARROW = 'M4 12 12 4M6.5 4H12v5.5', DOWN = 'M8 3v10M4 9l4 4 4-4', PLAY = 'M5 3.5v9l7.5-4.5z', PAUSE = 'M5.5 3.5v9M10.5 3.5v9'
const pct = (v: number): CSSProperties => ({ '--p': `${v * 100}%` }) as CSSProperties
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

type State = { dayId: string; tank: Tank; goal: Goal; marks: Mark[]; brush: Mark; revealed: boolean; hour: number; playing: boolean; warmer: boolean }
type Action =
  | { type: 'day'; id: string } | { type: 'tank'; tank: Partial<Tank> } | { type: 'goal'; goal: Goal } | { type: 'marks'; marks: Mark[] }
  | { type: 'brush'; brush: Mark } | { type: 'reveal'; play: boolean } | { type: 'hour'; hour: number } | { type: 'play'; playing: boolean }
  | { type: 'tick' } | { type: 'warmer'; warmer: boolean }
const initial: State = { dayId: 'heatwave', tank: { capKwh: 800, thickMm: 20, mat: 'bio5' }, goal: 'peak', marks: EMPTY, brush: 1, revealed: false, hour: 0, playing: false, warmer: false }
function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'day': return { ...s, dayId: a.id, marks: EMPTY, revealed: false, hour: 0, playing: false }
    case 'tank': return { ...s, tank: { ...s.tank, ...a.tank } }
    case 'goal': return { ...s, goal: a.goal }
    case 'marks': return { ...s, marks: a.marks }
    case 'brush': return { ...s, brush: a.brush }
    case 'reveal': return { ...s, revealed: true, hour: a.play ? 0 : s.hour, playing: a.play }
    case 'hour': return { ...s, hour: a.hour, playing: false }
    case 'play': return { ...s, playing: a.playing, hour: a.playing && s.hour >= 23 ? 0 : s.hour }
    case 'tick': return s.hour >= 23 ? { ...s, playing: false } : { ...s, hour: s.hour + 1 }
    case 'warmer': return { ...s, warmer: a.warmer }
  }
}

// Spans of hours where a plan freezes or melts, e.g. "3 AM to 10 AM".
function spans(frozen: number[], clock: number[]) {
  const span = (dir: number) => {
    const hs = clock.flatMap((_, h) => ((frozen[h + 1] - frozen[h]) * dir > 0.005 ? [h] : []))
    return hs.length ? `${clockLabel(clock[hs[0]])} to ${clockLabel((clock[hs[hs.length - 1]] + 1) % 24)}` : null
  }
  return { freeze: span(1), melt: span(-1) }
}
// Why a painted hour did nothing.
function trimReason(m: Mark, plan: Plan, h: number) {
  if (m === 0 || Math.abs(plan.frozen[h + 1] - plan.frozen[h]) >= 0.005) return null
  if (m > 0) return plan.frozen[h] >= 0.995 ? 'Tank already full' : 'Chiller already at full power'
  return plan.frozen[h] <= 0.005 ? 'Nothing left to melt' : 'No cooling needed this hour'
}

export default function App() {
  const [s, dispatch] = useReducer(reducer, initial)
  const [live, setLive] = useState<Partial<Record<City, Day>>>({})
  const [best, setBest] = useState<{ key: string; plan: Plan } | null>(null)
  const worker = useRef<Worker | null>(null), seq = useRef(0), busy = useRef(false)

  const day = isCity(s.dayId) ? live[s.dayId] : REPLAY.find((d) => d.id === s.dayId)
  const goal: Goal = s.goal === 'co2' && !day?.co2gPerKwh ? 'peak' : s.goal
  const key = day ? [day.id, day.source, s.tank.capKwh, s.tank.thickMm, s.tank.mat, goal].join('|') : ''

  useEffect(() => { if (isCity(s.dayId) && !live[s.dayId]) loadLive(s.dayId).then((d) => setLive((l) => ({ ...l, [d.id]: d }))) }, [s.dayId, live])
  useEffect(() => { if (!s.playing) return; const t = setInterval(() => dispatch({ type: 'tick' }), 500); return () => clearInterval(t) }, [s.playing])
  // Meltline's plan is worked out in a worker on every change, so revealing it is instant. Only the latest request counts.
  useEffect(() => {
    if (!day) return
    if (typeof Worker === 'undefined') { setBest({ key, plan: optimize(day, s.tank, MAX, goal) }); return }
    if (busy.current) { worker.current?.terminate(); worker.current = null }
    const w = (worker.current ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })), id = ++seq.current
    busy.current = true
    w.onmessage = (e: MessageEvent<{ id: number; plan: Plan }>) => { if (e.data.id === seq.current) { busy.current = false; setBest({ key, plan: e.data.plan }) } }
    w.postMessage({ id, day, tank: s.tank, maxKw: MAX, goal })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const options = (
    <select aria-label="Day" value={s.dayId} onChange={(e) => dispatch({ type: 'day', id: e.target.value })}>
      <optgroup label="Replay a real day in Sacramento">{REPLAY.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</optgroup>
      <optgroup label="Tomorrow's forecast, same school">{Object.entries(CITIES).map(([id, c]) => <option key={id} value={id}>Tomorrow in {c.name}</option>)}</optgroup>
    </select>
  )
  const top = (
    <header className="top">
      <p className="brand"><svg width="20" height="24" viewBox="0 0 20 24" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="21" rx="5" fill="none" stroke="currentColor" strokeOpacity=".55" /><rect className="core" x="6" y="8" width="8" height="11" rx="2.5" /></svg>Meltline</p>
      <div className="top-actions">{options}<Trust /></div>
    </header>
  )
  const hero = (scan?: ReactNode) => (
    <section className="hero">
      <div className="hero-copy">
      <p className="eyebrow"><i aria-hidden="true" />Thermal storage · AI forecast</p>
      <h1>Beat the <span className="hot">hottest day</span> on the grid.</h1>
      <p className="lede">Freeze the tank when power is easy. Melt it when the heat hits.</p>
      <p className="explain">On the hottest afternoons, air conditioning pushes buildings, and the grid, to their peak. A tank of phase-change material can store cold made at night and release it later. Meltline's neural net forecasts a school's cooling demand hour by hour, and its optimizer finds when to freeze and when to melt.</p>
      <div className="hero-actions"><a className="cta" href="#plan-h">Try it<span className="btn-ic" aria-hidden="true">{ic(DOWN)}</span></a><small>Free · open source · runs in your browser</small></div>
      </div>
      {scan}
    </section>
  )
  if (!day) return <main className="page">{top}{hero()}<p className="loading" role="status">Loading the forecast for {CITIES[s.dayId as City]?.name}…</p></main>

  const actual = s.warmer ? hotter(day) : day
  const none = score(actual, actual.coolKw)
  const painted = s.marks.some((m) => m !== 0)
  const yours = painted ? followMarks(actual, s.tank, MAX, s.marks) : null
  const plan = best && best.key.startsWith(`${day.id}|${day.source}|`) ? best.plan : null
  const bestOnDay = plan && (s.warmer ? followPlan(actual, s.tank, MAX, plan.frozen) : plan)
  const shown = s.revealed ? bestOnDay : null
  const working = !best || best.key !== key
  const M = METRIC[goal], val = (p: Score) => p[M.key] ?? 0
  const gain = (p: Score) => val(none) - val(p)
  const total = (kw: number[]) => kw.map((k, h) => k + actual.otherKw[h])
  const lines: Line[] = [{ id: 'none', name: 'No tank', kw: total(actual.coolKw) }]
  if (yours) lines.push({ id: 'yours', name: 'Your plan', kw: total(yours.coolKw) })
  if (shown) lines.push({ id: 'best', name: 'Meltline', kw: total(shown.coolKw) })

  let yourLine = 'You have a tank. Pick the hours to freeze it and melt it.'
  if (yours) {
    const d = Math.round(gain(yours)), at = actual.clock.indexOf(yours.peakClock)
    const newPeak = goal === 'peak' && yours.frozen[at + 1] > yours.frozen[at] + 0.005
    yourLine = d < 0 ? `Your plan's ${M.name} is ${num(-d)} ${M.unit} higher than with no tank.${newPeak ? ` Freezing at ${clockLabel(yours.peakClock)} made a new peak.` : ''}`
      : d > 0 ? `Your plan cuts the ${M.name} by ${num(d)} ${M.unit}.${s.revealed ? '' : ' Can Meltline beat it?'}` : `Your plan's ${M.name} is the same as with no tank.`
  }
  let bestLine = ''
  if (shown) {
    const d = Math.round(gain(shown)), sp = spans(shown.frozen, actual.clock)
    if (!sp.freeze || d <= 0) bestLine = `This tank can't lower the ${M.name} on this day.`
    else if (goal === 'peak') bestLine = `Meltline freezes from ${sp.freeze}, then melts from ${sp.melt}. Peak down ${num(d)} kW.`
    else if (goal === 'grid') bestLine = `4 to 9 PM is when ${day.co2gPerKwh ? "California's" : 'the'} grid is tightest. Saving the tank until then cuts those hours by ${num(d)} kW.`
    else bestLine = `Meltline freezes from ${sp.freeze}, when the grid's power is cleanest. ${d / val(none) < 0.05 ? `The saving is small: ${num(d)} kg` : `Carbon down ${num(d)} kg`} on this day.`
    if (s.warmer) bestLine += ' The day ran 2 °C hotter than forecast, and the plan was made without knowing.'
  }
  const notices: string[] = []
  if (day.source === 'saved') notices.push(`Couldn't reach the forecast. Showing one saved on ${new Date(day.savedOn + 'T12:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.`)
  const tMax = Math.max(...actual.tempC), bMax = day.wetBulbC ? Math.max(...day.wetBulbC) + (s.warmer ? 1 : 0) : -Infinity
  if (tMax > model.trainedTempC[1]) notices.push(`Hotter than any hour this model trained on (${Math.round(tMax)} °C here, ${Math.round(model.trainedTempC[1])} °C in training). Treat it as a rough estimate.`)
  else if (bMax > model.trainedWetBulbC[1]) notices.push(`More humid than any hour this model trained on (wet bulb ${Math.round(bMax)} °C here, ${Math.round(model.trainedWetBulbC[1])} °C in training). Treat it as a rough estimate.`)
  if (Math.max(...actual.coolKw) < 20) notices.push(`Not much cooling needed here tomorrow. Try ${day.id === 'perth' ? 'Singapore' : 'Perth'}.`)
  const timer = actual.clock.map((c) => (c >= 21 || c < 6 ? 1 : isEvening(c) ? -1 : 0)) as Mark[]
  const tankPlan = shown ?? yours
  const figure = (label: string, p: Score | null, empty: string, cls: string) => (
    <div className={'figure ' + cls}>
      <span className="fig-label">{label}</span>
      {p ? <><b className="fig-value">{num(val(p))} <small>{M.unit}</small></b>
        <span className={'fig-diff' + (cls !== 'none' && Math.round(gain(p)) !== 0 ? (gain(p) > 0 ? ' down' : ' up') : '')}>{cls === 'none' ? (goal === 'peak' ? `at ${clockLabel(p.peakClock)}` : 'baseline') : Math.round(gain(p)) === 0 ? 'same as no tank' : `${num(Math.abs(gain(p)))} ${M.unit} ${gain(p) > 0 ? 'lower' : 'higher'}`}</span></>
        : <><b className="fig-value">–</b><span className="fig-diff">{empty}</span></>}
    </div>
  )

  return (
    <main className="page">
      {top}
      {hero(<Scan tempC={actual.tempC} clock={actual.clock} place={day.place} hour={s.hour} />)}
      <div className="status">
      <p className="day-note">
        {day.source === 'replay' ? `${day.label}, Sacramento, CA. Real weather and grid data, replayed.` : `The same Sacramento school, placed in ${day.place}. 9 PM tonight to 9 PM tomorrow, local time.`}
        {' '}<span className="sim">Simulated</span>
      </p>
      {notices.map((n) => <p key={n} className="notice" role="status">{n}</p>)}
      </div>

      <div className="stage">
        <DayChart day={actual} lines={lines} hour={s.hour} goal={goal} />
        <TankView title={shown ? "Meltline's tank" : yours ? 'Your tank' : 'The tank'} frozen={tankPlan?.frozen ?? null} hour={s.hour} clock={actual.clock} tempC={actual.tempC} />
      </div>

      <section className="plan panel" aria-labelledby="plan-h">
        <div className="panel-head">
          <span className="idx" aria-hidden="true">03</span><h2 id="plan-h">Your plan</h2>
          <button type="button" className="link" onClick={() => dispatch({ type: 'marks', marks: timer })}>Try the usual timer</button>
          {painted && <button type="button" className="link" onClick={() => dispatch({ type: 'marks', marks: EMPTY })}>Clear</button>}
        </div>
        <Painter marks={s.marks} brush={s.brush} clock={actual.clock} trimmed={yours ? s.marks.map((m, h) => trimReason(m, yours, h)) : []}
          onMarks={(marks) => dispatch({ type: 'marks', marks })} onBrush={(brush) => dispatch({ type: 'brush', brush })} />
        <div className="play">
          <button type="button" className="ghost" onClick={() => dispatch({ type: 'play', playing: !s.playing })}>{ic(s.playing ? PAUSE : PLAY)}{s.playing ? 'Pause' : 'Play the day'}</button>
          <label className="scrub"><span className="vh">Hour</span>
            <input type="range" min={0} max={23} value={s.hour} style={pct(s.hour / 23)} aria-valuetext={clockLabel(actual.clock[s.hour])} onChange={(e) => dispatch({ type: 'hour', hour: Number(e.target.value) })} />
          </label>
          <output className="clock">{clockLabel(actual.clock[s.hour])}</output>
          <button type="button" className="primary" disabled={s.revealed && !working} onClick={() => dispatch({ type: 'reveal', play: !reducedMotion() })}>
            <span>{working && s.revealed ? 'Working it out…' : s.revealed ? "Showing Meltline's plan" : "Show Meltline's plan"}</span><span className="btn-ic" aria-hidden="true">{ic(ARROW)}</span></button>
        </div>
      </section>

      <div className="duo">
      <section className="results panel" aria-labelledby="goal-h">
        <div className="panel-head">
          <span className="idx" aria-hidden="true">04</span><h2 id="goal-h">Goal</h2>
          <div className="goals" role="radiogroup" aria-label="Goal">
            {(Object.keys(METRIC) as Goal[]).map((g) => {
              const off = g === 'co2' && !day.co2gPerKwh
              return <button key={g} type="button" role="radio" aria-checked={goal === g} disabled={off} title={off ? 'No grid carbon data for this city' : undefined}
                onClick={() => dispatch({ type: 'goal', goal: g })}>{METRIC[g].button}</button>
            })}
          </div>
          {!day.co2gPerKwh && <small className="muted">No grid carbon data for this city</small>}
        </div>
        <div className="figures">
          {figure('No tank', none, '', 'none')}
          {figure('Your plan', yours, 'Paint some hours above', 'yours')}
          {figure('Meltline', shown, "Press Show Meltline's plan", 'best')}
        </div>
        <div className="story" aria-live="polite">
          <p>{yourLine}</p>
          {bestLine && <p className="best-line">{bestLine}</p>}
        </div>
      </section>

      <section className="settings panel" aria-labelledby="set-h">
        <div className="panel-head"><span className="idx" aria-hidden="true">05</span><h2 id="set-h">Tank settings</h2></div>
        <div className="controls">
          <label>Size <b>{num(s.tank.capKwh)} kWh</b>
            <input type="range" min={200} max={1600} step={100} value={s.tank.capKwh} style={pct((s.tank.capKwh - 200) / 1400)} onChange={(e) => dispatch({ type: 'tank', tank: { capKwh: Number(e.target.value) } })} /></label>
          <label>Pack thickness
            <select value={s.tank.thickMm} onChange={(e) => dispatch({ type: 'tank', tank: { thickMm: Number(e.target.value) } })}>
              {[10, 20, 40, 60].map((t) => <option key={t} value={t}>{t} mm</option>)}</select>
            <small>Thicker packs melt more slowly. Cold gets trapped in the middle.</small></label>
          <label>Material
            <select value={s.tank.mat} onChange={(e) => dispatch({ type: 'tank', tank: { mat: e.target.value as Material } })}>
              {(Object.keys(MATERIALS) as Material[]).map((m) => <option key={m} value={m}>{MATERIALS[m].name}, melts at {MATERIALS[m].melt} °C</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={s.warmer} onChange={(e) => dispatch({ type: 'warmer', warmer: e.target.checked })} />
            Forecast was 2 °C too low</label>
        </div>
      </section>
      </div>

      <footer className="foot">
        <p>Simulated with NREL ComStock, Open-Meteo and CAISO data. PCM properties from Messenger et al. 2026.</p>
        <a href="https://github.com/rushtanu14/meltline">Source code {ic(ARROW)}</a>
      </footer>
    </main>
  )
}
