import { useEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { followMarks, followPlan, hotter, isEvening, MATERIALS, optimize, score, type Day, type Goal, type Mark, type Material, type Plan, type Score, type Tank } from './engine'
import { CITIES, loadLive, model, type City } from './live'
import daysJson from '../proof/out/days.json'
import { DayChart, type Callout, type Line, type PlanId } from './DayChart'
import { Painter } from './Painter'
import { TankView } from './Tank'
import { Trust } from './Trust'
import { clockLabel, num, spans } from './format'
import { Hero } from './Hero'
import CityScan from './CityScan'
import { reducedMotion, useTween } from './motion'

const REPLAY = daysJson as Day[], MAX = model.maxKw, EMPTY: Mark[] = Array(24).fill(0), HEAT = REPLAY.find((d) => d.id === 'heatwave')!
const GOALS = {
  peak: { key: 'peakKw', unit: 'kW', name: 'Peak', button: 'Minimize building peak', sub: (d: string, v: string) => `${d} to ${v} kW` },
  grid: { key: 'eveningKw', unit: 'kW', name: '4–9 PM peak', button: 'Help the grid', sub: (d: string) => `${d} during 4–9 PM` },
  co2: { key: 'co2Kg', unit: 'kg CO₂', name: 'Carbon', button: 'Cut carbon', sub: (d: string, v: string) => `${d} to ${v} kg` },
} as const
const NAMES: Record<PlanId, string> = { timer: 'Naive timer', yours: 'Your plan', best: 'Meltline' }
const PRESETS: [PlanId, string][] = [['timer', 'Test naive timer'], ['yours', 'Your manual plan'], ['best', 'Apply Meltline optimal']]
const isCity = (id: string): id is City => id in CITIES
const ic = (d: string) => <svg className="ic" viewBox="0 0 16 16" aria-hidden="true"><path d={d} /></svg>
const ARROW = 'M4 12 12 4M6.5 4H12v5.5', PLAY = 'M5 3.5v9l7.5-4.5z', PAUSE = 'M5.5 3.5v9M10.5 3.5v9'
const pct = (v: number): CSSProperties => ({ '--p': `${v * 100}%` }) as CSSProperties
const val = (p: Score, g: Goal) => p[GOALS[g].key] ?? 0
const signed = (v: number, unit = '') => `${Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : '±'}${num(Math.abs(v))}${unit}`

type State = { dayId: string; lastCity: City; tank: Tank; goal: Goal; marks: Mark[]; brush: Mark; view: PlanId; snap: number; hour: number; playing: boolean; warmer: boolean }
type Action =
  | { type: 'day'; id: string } | { type: 'tank'; tank: Partial<Tank> } | { type: 'goal'; goal: Goal } | { type: 'marks'; marks: Mark[] }
  | { type: 'brush'; brush: Mark } | { type: 'view'; view: PlanId; play: boolean } | { type: 'hour'; hour: number } | { type: 'play'; playing: boolean }
  | { type: 'tick' } | { type: 'warmer'; warmer: boolean }
const initial: State = { dayId: 'heatwave', lastCity: 'perth', tank: { capKwh: 800, thickMm: 20, mat: 'bio5' }, goal: 'peak', marks: EMPTY, brush: 1, view: 'yours', snap: 0, hour: 0, playing: false, warmer: false }
const HERO_KEY = [HEAT.id, HEAT.source, initial.tank.capKwh, initial.tank.thickMm, initial.tank.mat].join('|') // the hero always shows the record day with the default tank
function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'day': return { ...s, dayId: a.id, lastCity: isCity(a.id) ? a.id : s.lastCity, marks: EMPTY, view: 'yours', hour: 0, playing: false }
    case 'tank': return { ...s, tank: { ...s.tank, ...a.tank } }
    case 'goal': return { ...s, goal: a.goal }
    case 'marks': return { ...s, marks: a.marks, view: 'yours' } // editing any schedule makes it yours
    case 'brush': return { ...s, brush: a.brush }
    case 'view': return { ...s, view: a.view, snap: a.view === 'best' ? s.snap + 1 : s.snap, hour: a.play ? 0 : s.hour, playing: a.play }
    case 'hour': return { ...s, hour: a.hour, playing: false }
    case 'play': return { ...s, playing: a.playing, hour: a.playing && s.hour >= 23 ? 0 : s.hour }
    case 'tick': return s.hour >= 23 ? { ...s, playing: false } : { ...s, hour: s.hour + 1 }
    case 'warmer': return { ...s, warmer: a.warmer }
  }
}

// Why a painted hour did nothing.
function trimReason(m: Mark, plan: Plan, h: number) {
  if (m === 0 || Math.abs(plan.frozen[h + 1] - plan.frozen[h]) >= 0.005) return null
  if (m > 0) return plan.frozen[h] >= 0.995 ? 'Tank already full' : 'Chiller already at full power'
  return plan.frozen[h] <= 0.005 ? 'Tank depleted — freeze overnight first' : 'No cooling load to melt into'
}
const toMarks = (p: Plan) => p.frozen.slice(1).map((f, h) => (f - p.frozen[h] > 0.005 ? 1 : f - p.frozen[h] < -0.005 ? -1 : 0)) as Mark[]

type Kpi = { view: PlanId | null; peak: number; peakAt: number; dPeak: number; eve: number; dEve: number; change: number; goal: Goal; from: number; to: number }
// The live KPI strip. Numbers ease to new values, so a goal or schedule change reads as a shift, not a jump.
function Kpis({ k }: { k: Kpi }) {
  const [peak, eve, change, to] = useTween([k.peak, k.eve, k.change, k.to])
  const tone = (d: number) => (d < -0.5 ? 'down ' + k.view : d > 0.5 ? 'up' : 'flat'), G = GOALS[k.goal]
  return (
    <div className="kpis">
      <div className="kpi peak"><span className="kpi-label">Peak demand</span><b className="kpi-value">{num(peak)} <small>kW</small></b>
        <span className="kpi-foot"><span className={'badge ' + tone(k.dPeak)}>{signed(k.dPeak, ' kW')}</span>at {clockLabel(k.peakAt)}</span></div>
      <div className="kpi eve"><span className="kpi-label">4–9 PM grid draw</span><b className="kpi-value">{num(eve)} <small>kWh</small></b>
        <span className="kpi-foot"><span className={'badge ' + tone(k.dEve)}>{signed(k.dEve, ' kWh')}</span>vs uncontrolled</span></div>
      <div className="kpi delta"><span className="kpi-label">Delta vs uncontrolled</span><b className={'kpi-value ' + tone(k.change)}>{signed(change, '%')}</b>
        <span className="kpi-foot"><span className={'badge who ' + (k.view ?? 'none')}>{k.view ? NAMES[k.view] : 'No schedule'}</span>{G.name} {num(k.from)} → {num(to)} {G.unit}</span></div>
    </div>
  )
}

export default function App() {
  const [s, dispatch] = useReducer(reducer, initial)
  const [hover, setHover] = useState<number | null>(null)
  const [live, setLive] = useState<Partial<Record<City, Day>>>({})
  const [best, setBest] = useState<{ key: string; plans: Partial<Record<Goal, Plan>> } | null>(null)
  const [heroPlans, setHeroPlans] = useState<Partial<Record<Goal, Plan>> | null>(null)
  const got = (b: { key: string; plans: Partial<Record<Goal, Plan>> }) => { setBest(b); if (b.key === HERO_KEY) setHeroPlans((p) => p ?? b.plans) }
  const worker = useRef<Worker | null>(null), seq = useRef(0), busy = useRef(false)

  const day = isCity(s.dayId) ? live[s.dayId] : REPLAY.find((d) => d.id === s.dayId)
  const goals: Goal[] = day?.co2gPerKwh ? ['peak', 'grid', 'co2'] : ['peak', 'grid']
  const goal: Goal = goals.includes(s.goal) ? s.goal : 'peak'
  const key = day ? [day.id, day.source, s.tank.capKwh, s.tank.thickMm, s.tank.mat].join('|') : ''

  useEffect(() => { if (isCity(s.dayId) && !live[s.dayId]) loadLive(s.dayId).then((d) => setLive((l) => ({ ...l, [d.id]: d }))) }, [s.dayId, live])
  useEffect(() => { if (!s.playing) return; const t = setInterval(() => dispatch({ type: 'tick' }), 500); return () => clearInterval(t) }, [s.playing])
  // Meltline's plans, one per goal, are worked out in a worker on every change, so applying one is instant. Only the latest request counts.
  useEffect(() => {
    if (!day) return
    if (typeof Worker === 'undefined') { got({ key, plans: Object.fromEntries(goals.map((g) => [g, optimize(day, s.tank, MAX, g)])) }); return }
    if (busy.current) { worker.current?.terminate(); worker.current = null }
    const w = (worker.current ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })), id = ++seq.current
    busy.current = true
    w.onmessage = (e: MessageEvent<{ id: number; plans: Partial<Record<Goal, Plan>> }>) => { if (e.data.id === seq.current) { busy.current = false; got({ key, plans: e.data.plans }) } }
    w.postMessage({ id, day, tank: s.tank, maxKw: MAX, goals })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const isLive = isCity(s.dayId)
  const header = (goalSwitch: ReactNode) => (
    <header className="top">
      <h2 className="brand"><svg width="18" height="22" viewBox="0 0 20 24" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="21" rx="4" fill="none" stroke="currentColor" strokeOpacity=".55" /><rect className="core" x="6" y="8" width="8" height="11" rx="2" /></svg>
        Meltline<span className="vh"> simulator: plan a thermal storage tank for the hottest day</span></h2>
      <div className="scenario">
        <div className="seg" role="radiogroup" aria-label="Scenario">
          <button type="button" role="radio" aria-checked={!isLive} onClick={() => isLive && dispatch({ type: 'day', id: 'heatwave' })}>Replay</button>
          <button type="button" role="radio" aria-checked={isLive} onClick={() => !isLive && dispatch({ type: 'day', id: s.lastCity })}>Live forecast</button>
        </div>
        <select aria-label={isLive ? 'City' : 'Replay day'} value={s.dayId} onChange={(e) => dispatch({ type: 'day', id: e.target.value })}>
          {isLive ? Object.entries(CITIES).map(([id, c]) => <option key={id} value={id}>Tomorrow in {c.name}</option>) : REPLAY.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
      </div>
      {goalSwitch}
      <Trust tank={s.tank} />
    </header>
  )
  const hero = <><Hero day={HEAT} plans={heroPlans} onReplay={() => isLive && dispatch({ type: 'day', id: 'heatwave' })} /><CityScan />
    <div className="lab-intro">
      <p className="eyebrow"><span className="pulse" aria-hidden="true" />Building lab · one Sacramento school, hour by hour</p>
      <h2>Paint a freeze schedule. Then watch Meltline beat it.</h2>
      <p className="lede">Zoom in on a single building: replay the record heat day, test a naive timer, draw your own plan, and see exactly where the optimizer finds the extra kilowatts.</p>
    </div></>
  if (!day) return <>{hero}<main className="app" id="simulator">{header(null)}<p className="loading" role="status">Loading tomorrow's forecast for {CITIES[s.dayId as City]?.name}…</p></main></>

  const actual = s.warmer ? hotter(day) : day
  const none = score(actual, actual.coolKw)
  const total = (kw: number[]) => kw.map((k, h) => k + actual.otherKw[h])
  const fresh = best && best.key.startsWith(`${day.id}|${day.source}|`) ? best.plans : null, working = !best || best.key !== key
  const onDay = (p?: Plan) => (p ? (s.warmer ? followPlan(actual, s.tank, MAX, p.frozen) : p) : null)
  const bestAll = Object.fromEntries(goals.map((g) => [g, onDay(fresh?.[g])])) as Partial<Record<Goal, Plan | null>>
  const goalSub = (g: Goal) => {
    const p = bestAll[g]; if (!p) return '…'
    const d = ((val(p, g) - val(none, g)) / val(none, g)) * 100
    return Math.round(d) >= 0 ? 'no gain here' : GOALS[g].sub(`−${Math.abs(Math.round(d))}%`, num(val(p, g)))
  }
  const goalSwitch = (
    <div className="seg goals" role="radiogroup" aria-label="Goal">
      {(Object.keys(GOALS) as Goal[]).map((g) => {
        const off = !goals.includes(g)
        return <button key={g} type="button" role="radio" aria-checked={goal === g} disabled={off} title={off ? 'No grid carbon data for this city' : undefined}
          onClick={() => dispatch({ type: 'goal', goal: g })}>{GOALS[g].button}<small>{off ? 'no carbon data' : goalSub(g)}</small></button>
      })}
    </div>
  )
  const timerMarks = actual.clock.map((c) => (c >= 21 || c < 6 ? 1 : isEvening(c) ? -1 : 0)) as Mark[]
  const painted = s.marks.some((m) => m !== 0)
  const plans: Record<PlanId, Plan | null> = { timer: followMarks(actual, s.tank, MAX, timerMarks), yours: painted ? followMarks(actual, s.tank, MAX, s.marks) : null, best: bestAll[goal] ?? null }
  const view = s.view, plan = plans[view], hour = hover ?? s.hour
  const marks = view === 'yours' ? s.marks : view === 'timer' ? timerMarks : plan ? toMarks(plan) : EMPTY
  const trimmed = plan && view !== 'best' ? marks.map((m, h) => trimReason(m, plan, h)) : []

  const base = total(actual.coolKw)
  const active: Line | null = plan ? { id: view, name: NAMES[view], kw: total(plan.coolKw) } : null
  const rows: Line[] = [{ id: 'none', name: 'Uncontrolled', kw: base }]
  if (view === 'timer') rows.push({ id: 'timer', name: NAMES.timer, kw: total(plans.timer!.coolKw) })
  rows.push({ id: 'yours', name: NAMES.yours, kw: plans.yours && total(plans.yours.coolKw) }, { id: 'best', name: NAMES.best, kw: plans.best && total(plans.best.coolKw) })
  const ceiling = Math.max(...[plans.timer, plans.yours, ...Object.values(bestAll)].flatMap((p) => (p ? total(p.coolKw) : base)))
  let callout: Callout | null = null
  if (plan && plan.peakKw > none.peakKw + 0.5) {
    const h = actual.clock.indexOf(plan.peakClock)
    callout = { h, title: `Rebound peak · ${num(plan.peakKw)} kW`, text: `Freezing at ${clockLabel(plan.peakClock)} stacks the chiller on the evening load: ${num(plan.peakKw - none.peakKw)} kW above the uncontrolled peak.` }
  }

  const M = GOALS[goal], gain = (p: Score) => val(none, goal) - val(p, goal), unit = M.unit
  let story = 'Paint hours to freeze and melt the tank, or test the naive timer first.'
  if (view === 'best') {
    const sp = plan && spans(plan.frozen, actual.clock), d = plan ? Math.round(gain(plan)) : 0
    if (!plan) story = 'Working out Meltline’s plan…'
    else if (!sp!.freeze || d <= 0) story = `This tank can't lower the ${M.name.toLowerCase()} on this day.`
    else if (goal === 'peak') story = `Meltline freezes from ${sp!.freeze}, then melts from ${sp!.melt}. Peak down ${num(d)} kW.`
    else if (goal === 'grid') story = `4 to 9 PM is when ${day.co2gPerKwh ? "California's" : 'the'} grid is tightest. Saving the cold until then cuts those hours by ${num(d)} kW.`
    else story = `Meltline freezes from ${sp!.freeze}, when the grid's power is cleanest. ${d / val(none, goal) < 0.05 ? `The saving is small: ${num(d)} kg` : `Carbon down ${num(d)} kg`} on this day.`
    if (plan && s.warmer) story += ' The day ran 2 °C hotter than forecast, and the plan was made without knowing.'
  } else if (plan) {
    const d = Math.round(gain(plan)), at = actual.clock.indexOf(plan.peakClock), who = NAMES[view]
    const newPeak = goal === 'peak' && plan.frozen[at + 1] > plan.frozen[at] + 0.005
    story = (view === 'timer' ? 'The naive timer freezes all night and melts from 4 to 9 PM. ' : '') +
      (d < 0 ? `${who}'s ${M.name.toLowerCase()} is ${num(-d)} ${unit} higher than uncontrolled.${newPeak ? ` Freezing at ${clockLabel(plan.peakClock)} made a new peak.` : ''}`
        : d > 0 ? `${who} cuts the ${M.name.toLowerCase()} by ${num(d)} ${unit}.${view === 'yours' ? ' Can Meltline beat it?' : ''}` : `${who}'s ${M.name.toLowerCase()} is the same as uncontrolled.`)
  }
  const notices: string[] = []
  if (day.source === 'saved') notices.push(`Couldn't reach the forecast. Showing one saved on ${new Date(day.savedOn + 'T12:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.`)
  const tMax = Math.max(...actual.tempC), bMax = day.wetBulbC ? Math.max(...day.wetBulbC) + (s.warmer ? 1 : 0) : -Infinity
  if (tMax > model.trainedTempC[1]) notices.push(`Hotter than any hour the model trained on (${Math.round(tMax)} °C vs ${Math.round(model.trainedTempC[1])} °C). Treat it as a rough estimate.`)
  else if (bMax > model.trainedWetBulbC[1]) notices.push(`More humid than any hour the model trained on (wet bulb ${Math.round(bMax)} °C vs ${Math.round(model.trainedWetBulbC[1])} °C). Treat it as a rough estimate.`)
  if (Math.max(...actual.coolKw) < 20) notices.push(`Not much cooling needed here tomorrow. Try ${day.id === 'perth' ? 'Singapore' : 'Perth'}.`)

  const eveKwh = (kw: number[]) => kw.reduce((a, v, h) => a + (isEvening(actual.clock[h]) ? v : 0), 0)
  const subj = plan ?? none, eve = eveKwh(total((plan ?? { coolKw: actual.coolKw }).coolKw)), eve0 = eveKwh(base)
  const kpi: Kpi = { view: plan ? view : null, peak: subj.peakKw, peakAt: subj.peakClock, dPeak: subj.peakKw - none.peakKw, eve, dEve: eve - eve0,
    change: ((val(subj, goal) - val(none, goal)) / val(none, goal)) * 100, goal, from: val(none, goal), to: val(subj, goal) }
  const caption = day.source === 'replay' ? `${day.label.split(':')[0]} · Sacramento school · ${num(none.peakKw)} kW uncontrolled peak`
    : `Tomorrow in ${day.place}, 9 PM to 9 PM local · Sacramento school model · ${num(none.peakKw)} kW uncontrolled peak`

  return (<>
    {hero}
    <main className="app" id="simulator">
      {header(goalSwitch)}
      <section className="telemetry" aria-label="Scenario and live results">
        <div className="scene">
          <p className="day-note">{caption} <span className="sim">Simulated</span></p>
          {notices.map((n) => <p key={n} className="notice" role="status">{n}</p>)}
        </div>
        <Kpis k={kpi} />
      </section>

      <div className="work">
        <DayChart day={actual} base={base} active={active} rows={rows} ceiling={ceiling} hour={hour} hover={hover} callout={callout} onHover={setHover} />
          <section className="plan panel" aria-labelledby="plan-h">
            <div className="panel-head">
              <h2 id="plan-h">Tank schedule</h2>
              <div className="seg presets" role="radiogroup" aria-label="Schedule">
                {PRESETS.map(([id, label]) => <button key={id} type="button" role="radio" className={'p-' + id} aria-checked={view === id}
                  onClick={() => dispatch({ type: 'view', view: id, play: id === 'best' && !reducedMotion() })}>{label}</button>)}
              </div>
              {view === 'yours' && painted && <button type="button" className="link" onClick={() => dispatch({ type: 'marks', marks: EMPTY })}>Clear</button>}
              {view === 'best' && working && <small className="muted">Working it out…</small>}
            </div>
            <p className="story" aria-live="polite">{story}</p>
            <Painter marks={marks} brush={s.brush} clock={actual.clock} trimmed={trimmed} hour={hour} snap={view === 'best' ? s.snap : 0}
              onMarks={(m) => dispatch({ type: 'marks', marks: m })} onBrush={(b) => dispatch({ type: 'brush', brush: b })} onHover={setHover}>
              <div className="play">
                <button type="button" className="ghost" onClick={() => dispatch({ type: 'play', playing: !s.playing })}>{ic(s.playing ? PAUSE : PLAY)}{s.playing ? 'Pause' : 'Play the day'}</button>
                <label className="scrub"><span className="vh">Hour</span>
                  <input type="range" min={0} max={23} value={s.hour} style={pct(s.hour / 23)} aria-valuetext={clockLabel(actual.clock[s.hour])} onChange={(e) => dispatch({ type: 'hour', hour: Number(e.target.value) })} />
                </label>
                <output className="clock">{clockLabel(actual.clock[hour])}</output>
              </div>
            </Painter>
          </section>
          <TankView title={plan ? (view === 'best' ? "Meltline's tank" : view === 'timer' ? "Timer's tank" : 'Your tank') : 'The tank'} frozen={plan?.frozen ?? null} hour={hour} clock={actual.clock} tempC={actual.tempC} />
          <section className="settings panel" aria-labelledby="set-h">
            <div className="panel-head"><h2 id="set-h">Tank settings</h2></div>
            <div className="controls">
              <label>Size <b>{num(s.tank.capKwh)} kWh</b>
                <input type="range" min={200} max={1600} step={100} value={s.tank.capKwh} style={pct((s.tank.capKwh - 200) / 1400)} onChange={(e) => dispatch({ type: 'tank', tank: { capKwh: Number(e.target.value) } })} /></label>
              <label>Pack thickness
                <select value={s.tank.thickMm} title="Thicker packs melt more slowly: cold gets trapped in the middle." onChange={(e) => dispatch({ type: 'tank', tank: { thickMm: Number(e.target.value) } })}>
                  {[10, 20, 40, 60].map((t) => <option key={t} value={t}>{t} mm</option>)}</select></label>
              <label>Material
                <select value={s.tank.mat} onChange={(e) => dispatch({ type: 'tank', tank: { mat: e.target.value as Material } })}>
                  {(Object.keys(MATERIALS) as Material[]).map((m) => <option key={m} value={m}>{MATERIALS[m].name}, {MATERIALS[m].melt} °C</option>)}</select></label>
              <label className="check"><input type="checkbox" checked={s.warmer} onChange={(e) => dispatch({ type: 'warmer', warmer: e.target.checked })} />
                Forecast was 2 °C too low</label>
            </div>
          </section>
      </div>

      <footer className="foot">
        <p className="honest">Simulated data — no real-world building measurements.</p>
        <p>NREL ComStock school · Open-Meteo weather · CAISO grid · PCM data from Messenger et al. 2026</p>
        <a href="https://github.com/rushtanu14/meltline">Source code {ic(ARROW)}</a>
      </footer>
    </main>
  </>)
}
