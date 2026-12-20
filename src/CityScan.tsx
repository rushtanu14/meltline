// The city scan: pick a downtown, see every building's cooling load in 3D, and get a freeze/melt plan per building.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ACTION_COLOR, LOAD_RAMP, NOT_MODELED, PROFILES, PROFILE_SOURCE, REPLAY, SAVE_RAMP, TYPE_GROUPS, actionAt, fromHourly, isKind, loadAt, mw, parseBuildings, placeName, planKinds,
  scanDistrict, tips, type Building, type ColorMode, type Kind, type KindPlan, type OsmElement, type Scan, type Weather } from './district'
import { clockLabel, num, spans } from './format'
import { fetchHourly, savedForecast, weatherRows } from './live'
import { PLACES, geocode, loadBuildings, presetPlace, type Found, type Place, type PlaceId } from './places'
import type { HeightMode } from './CityMap'

const CityMap = lazy(() => import('./CityMap'))
type Status = { kind: 'idle' | 'loading' | 'ready' | 'error'; text: string }
const MODES: { id: ColorMode; label: string; hint: string }[] = [
  { id: 'plan', label: 'Plan', hint: 'What each building does this hour: freeze, melt or rest' },
  { id: 'load', label: 'Load', hint: 'Cooling plus lights and plugs this hour, with no tank' },
  { id: 'savings', label: 'Savings', hint: 'Peak cut each building gets from its tank' },
  { id: 'type', label: 'Type', hint: 'Building type from OpenStreetMap' },
]
const CONTAINER_M3 = 33.2 // inside a 20 ft shipping container
const pct = (from: number, to: number) => (from > 0 ? Math.round(((from - to) / from) * 100) : 0)
const icon = (d: string) => <svg className="ic" viewBox="0 0 16 16" aria-hidden="true"><path d={d} /></svg>
const KIND_ICON: Record<Kind, string> = {
  office: 'M3 14.5V2h7v12.5M10 6h3v8.5M1.5 14.5h13M5.5 5h2M5.5 8h2M5.5 11h2',
  retail: 'M3 5.5h10l-1 9H4zM5.5 5.5V4a2.5 2.5 0 0 1 5 0v1.5',
  school: 'M1.5 6 8 3l6.5 3L8 9zM4 7.5V11c1.2 1.1 2.5 1.6 4 1.6s2.8-.5 4-1.6V7.5',
  hotel: 'M1.5 13.5V3.5M1.5 10h13v3.5M14.5 10V8.5a2 2 0 0 0-2-2H7V10M3.5 8a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 0 0-2.5 0',
  restaurant: 'M4 2v4.5a1.5 1.5 0 0 0 3 0V2M5.5 2v12.5M11.5 14.5V2c-1.4.8-2 2.3-2 4.5V9h2',
  health: 'M6 2.5h4V6h3.5v4H10v3.5H6V10H2.5V6H6z',
}

async function tomorrowFor(p: Place): Promise<Weather | null> {
  try { return fromHourly((await fetchHourly(p.lat, p.lon)).w, `Tomorrow in ${p.name}`, 'forecast') } catch {
    if (!p.preset) return null
    const s = savedForecast(p.preset)
    return fromHourly(weatherRows(s.raw, s.savedOn), `Tomorrow in ${p.name}`, 'saved', s.savedOn)
  }
}

export default function CityScan() {
  const root = useRef<HTMLElement>(null)
  const [near, setNear] = useState(false), [noGl, setNoGl] = useState(false)
  const [place, setPlace] = useState<Place>(presetPlace('sacramento'))
  const [data, setData] = useState<{ key: string; buildings: Building[]; tomorrow: Weather | null; fromTiles?: boolean } | null>(null)
  const [tiles, setTiles] = useState<{ key: string; tomorrow: Weather | null } | null>(null) // waiting on the basemap for buildings
  const [record, setRecord] = useState(true) // open on the record day: a mild tomorrow leaves every tank idle
  const [scan, setScan] = useState<Scan | null>(null)
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: 'Scroll here to load the city' })
  const [hour, setHour] = useState(18), [playing, setPlaying] = useState(false), [peek, setPeek] = useState<number | null>(null)
  const [mode, setMode] = useState<ColorMode>('plan'), [height, setHeight] = useState<HeightMode>('real')
  const [selected, setSelected] = useState<number | null>(null)
  const [q, setQ] = useState(''), [found, setFound] = useState<Found[] | null>(null), [searchMsg, setSearchMsg] = useState('')

  // Load nothing until the section is close: the map, the buildings and the forecast are all network work.
  useEffect(() => {
    const el = root.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect() } }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    let live = true
    setStatus({ kind: 'loading', text: `Reading OpenStreetMap buildings in ${place.name}…` }); setSelected(null)
    Promise.all([loadBuildings(place).catch(() => null), tomorrowFor(place)]).then(([els, tomorrow]) => {
      if (!live) return
      if (!els) { setTiles({ key: place.key, tomorrow }); setStatus({ kind: 'loading', text: 'OpenStreetMap servers are busy. Reading buildings from the map tiles…' }); return }
      const buildings = parseBuildings(els)
      if (!tomorrow) setRecord(true)
      setData({ key: place.key, buildings, tomorrow })
    }).catch((e: Error) => live && setStatus({ kind: 'error', text: e.message || 'Could not load this place.' }))
    return () => { live = false }
  }, [near, place])

  // Plan each building type present (about 30 ms a type), then scale to every building. A beat of delay lets the status paint first.
  useEffect(() => {
    if (!data) return
    const w = record || !data.tomorrow ? REPLAY : data.tomorrow
    setStatus({ kind: 'loading', text: `Planning ${num(data.buildings.length)} buildings…` })
    const t = setTimeout(() => {
      const kinds = [...new Set(data.buildings.map((b) => b.use).filter(isKind))]
      const s = scanDistrict(data.buildings, planKinds(kinds, w), w)
      setScan(s); setHour(Math.max(0, s.baseKw.indexOf(s.basePeak)))
      setStatus(data.buildings.length ? { kind: 'ready', text: '' } : { kind: 'error', text: 'OpenStreetMap has no buildings mapped here. Try a downtown.' })
    }, 40)
    return () => clearTimeout(t)
  }, [data, record])

  useEffect(() => { if (!playing) return; const t = setInterval(() => setHour((h) => (h + 1) % 24), 650); return () => clearInterval(t) }, [playing])

  const search = async (e: FormEvent) => {
    e.preventDefault()
    const text = q.trim()
    if (text.length < 2) { setSearchMsg('Type a city or neighborhood.'); return }
    setSearchMsg('Searching…'); setFound(null)
    try { const r = await geocode(text); setFound(r); setSearchMsg(r.length ? '' : `No place called “${text}”.`) } catch { setSearchMsg('Search is offline. Pick a preset city.') }
  }
  const go = (p: Place) => { setFound(null); setSearchMsg(''); setScan(null); setData(null); setTiles(null); setPlace(p) }
  const fromTiles = (key: string, els: OsmElement[]) => {
    if (tiles?.key !== key) return
    setTiles(null); if (!tiles.tomorrow) setRecord(true)
    setData({ key, buildings: parseBuildings(els), tomorrow: tiles.tomorrow, fromTiles: true })
  }
  useEffect(() => { if (noGl && tiles) setStatus({ kind: 'error', text: 'The free OpenStreetMap servers are busy and 3D is off, so there is no other source. Try again in a minute, or pick a preset.' }) }, [noGl, tiles])

  const tipList = useMemo(() => (scan ? tips(scan) : []), [scan])
  const kinds = useMemo(() => (scan ? (Object.values(scan.plans) as KindPlan[]).sort((a, b) => kindFloor(scan, b.kind) - kindFloor(scan, a.kind)) : []), [scan])
  const top = useMemo(() => (scan ? [...scan.buildings].filter((b) => b.cutKw > 0).sort((a, b) => b.cutKw - a.cutKw).slice(0, 8) : []), [scan])
  const sel = selected !== null && scan ? scan.buildings[selected] : null
  const w = scan?.weather, tMax = w ? Math.max(...w.tempC) : 0

  return (
    <section className="city" id="city" ref={root} aria-labelledby="city-h">
      <div className="city-head">
        <div>
          <p className="eyebrow">City scan · OpenStreetMap × NREL ComStock</p>
          <h2 id="city-h">Which buildings should freeze tonight?</h2>
          <p className="lede">Pick a downtown. Meltline types every building from OpenStreetMap, forecasts its cooling with a neural net trained on NREL's ComStock simulations, and plans when each one should freeze and melt.</p>
        </div>
      </div>

      <div className={'city-stage' + (noGl ? ' no-gl' : '')}>
        {near && !noGl ? <Suspense fallback={null}><CityMap scan={scan} mode={mode} height={height} hour={hour} selected={selected} onSelect={setSelected} center={[place.lon, place.lat]} placeKey={place.key} onNoGl={() => setNoGl(true)} tilesFor={tiles?.key ?? null} onTiles={fromTiles} /></Suspense> : null}
        {noGl && <p className="city-nogl">3D needs WebGL, which this browser has turned off. Every number is in the tables below.</p>}
        {status.kind !== 'ready' && <p className={'city-status ' + status.kind} role="status">{status.kind === 'loading' && <span className="spin" aria-hidden="true" />}{status.text}</p>}

        <div className="glass city-find">
          <form onSubmit={search} role="search">
            <label className="vh" htmlFor="city-q">Search a city</label>
            <div className="find">
              {icon('M7 12.5a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11ZM11 11l3.5 3.5')}
              <input id="city-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any city" autoComplete="off" />
              <button type="submit" className="find-go">Scan</button>
            </div>
          </form>
          {searchMsg && <p className="find-msg" role="status">{searchMsg}</p>}
          {found && found.length > 0 && <ul className="found">{found.map((f) => <li key={`${f.lat},${f.lon}`}><button type="button" onClick={() => go({ key: `${f.lat},${f.lon}`, name: f.name, area: f.where, lat: f.lat, lon: f.lon })}><b>{f.name}</b><small>{f.where}</small></button></li>)}</ul>}
          <div className="place-chips" role="group" aria-label="Preset downtowns">
            {(Object.keys(PLACES) as PlaceId[]).map((id) => <button key={id} type="button" aria-pressed={place.key === id} onClick={() => place.key !== id && go(presetPlace(id))}>{PLACES[id].name}</button>)}
          </div>
          <div className="seg mini wx" role="radiogroup" aria-label="Weather">
            <button type="button" role="radio" aria-checked={!record} disabled={!!data && !data.tomorrow} onClick={() => setRecord(false)}>Tomorrow</button>
            <button type="button" role="radio" aria-checked={record} onClick={() => setRecord(true)}>Record heat</button>
          </div>
          {data?.fromTiles && <p className="wx-note">Buildings from the basemap tiles: OpenStreetMap's servers were busy.</p>}
          {w && <p className="wx-note">{w.source === 'replay' ? `Sacramento's Sept 6, 2022 record day, applied here · ${tMax.toFixed(0)} °C` : `${w.label} · high ${tMax.toFixed(0)} °C${w.source === 'saved' ? ` · saved ${w.savedOn}` : ''}`}</p>}
        </div>

        {scan && (
          <aside className="city-side" aria-label="District results">
            <div className="glass kpi-card">
              <p className="kc-label">District peak · {clockLabel(scan.peakClock)}</p>
              <p className="kc-big"><span>{mw(scan.basePeak)}</span><span className="arrow" aria-hidden="true">→</span><b>{mw(scan.planPeak)}</b></p>
              <p className={'kc-delta' + (pct(scan.basePeak, scan.planPeak) > 0 ? ' on' : '')}>−{pct(scan.basePeak, scan.planPeak)}% with Meltline's plans</p>
              <dl className="kc-grid">
                <div><dt>Tanks to install</dt><dd>{scan.tankKwh >= 1000 ? `${(scan.tankKwh / 1000).toFixed(1)} MWh` : `${num(scan.tankKwh)} kWh`}</dd></div>
                <div><dt>Bio-PCM</dt><dd>{num(scan.pcmM3)} m³{scan.pcmM3 > CONTAINER_M3 / 2 ? <small> ≈ {num(scan.pcmM3 / CONTAINER_M3)} containers</small> : null}</dd></div>
                <div><dt>Buildings modeled</dt><dd>{num(scan.modeled)}<small> / {num(scan.buildings.length)}</small></dd></div>
                <div><dt>Floor area</dt><dd>{(scan.floorM2 / 1e6).toFixed(2)}<small> M m²</small></dd></div>
              </dl>
            </div>
            {sel ? <BuildingCard b={sel} scan={scan} hour={hour} onClose={() => setSelected(null)} /> : (
              <div className="glass tips">
                <p className="kc-label">What to do</p>
                <ul>{tipList.map((t) => <li key={t.title} className={'advice ' + t.tone}><b>{t.title}</b><span>{t.body}</span></li>)}</ul>
              </div>
            )}
          </aside>
        )}

        {scan && w && (
          <div className="glass city-bar">
            <button type="button" className="play" aria-label={playing ? 'Pause the day' : 'Play the day'} onClick={() => setPlaying((p) => !p)}>{playing ? icon('M5 3v10M11 3v10') : icon('M5 3l8 5-8 5z')}</button>
            <div className="day" onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPeek(Math.max(0, Math.min(23, Math.floor(((e.clientX - r.left) / r.width) * 24)))) }} onPointerLeave={() => setPeek(null)}>
              <div className="day-top"><b>{clockLabel(w.clock[hour])}</b><span>{w.tempC[hour].toFixed(0)} °C · district {mw(scan.planKw[hour])}{scan.planKw[hour] !== scan.baseKw[hour] ? ` (no tank ${mw(scan.baseKw[hour])})` : ''}</span></div>
              <div className="strip" aria-hidden="true">{w.clock.map((c, h) => { const d = scan.planKw[h] - scan.baseKw[h], m = Math.min(1, Math.abs(d) / (scan.basePeak * 0.08)); return <i key={h} style={{ background: Math.abs(d) < scan.basePeak * 0.004 ? ACTION_COLOR.idle : d > 0 ? ACTION_COLOR.freeze : ACTION_COLOR.melt, opacity: 0.35 + 0.65 * m }} className={h === hour ? 'now' : ''} title={clockLabel(c)} /> })}</div>
              <input type="range" min={0} max={23} value={hour} aria-label="Hour of the day" aria-valuetext={clockLabel(w.clock[hour])} onChange={(e) => { setPlaying(false); setHour(Number(e.target.value)) }} />
              {peek !== null && <><span className="day-hover" style={{ left: `${((peek + 0.5) / 24) * 100}%` }} />
                <div className="strip-tip" aria-hidden="true" style={{ left: `${Math.min(88, Math.max(12, ((peek + 0.5) / 24) * 100))}%` }}>
                  <span className="tip-k">{clockLabel(w.clock[peek])} · {w.tempC[peek].toFixed(0)} °C</span>
                  <b>{mw(scan.planKw[peek])} with tanks</b><span>{mw(scan.baseKw[peek])} without</span>
                  <span><i style={{ background: ACTION_COLOR[dAct(scan, peek)] }} />{ACTION_WORD[dAct(scan, peek)]}</span>
                </div></>}
              <div className="day-ticks" aria-hidden="true">{[0, 6, 12, 18].map((h) => <span key={h}>{clockLabel(w.clock[h])}</span>)}<span>{clockLabel(w.clock[0])}</span></div>
            </div>
            <div className="bar-ctl">
              <div className="seg mini" role="radiogroup" aria-label="Color buildings by">{MODES.map((m) => <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} title={m.hint} onClick={() => setMode(m.id)}>{m.label}</button>)}</div>
              <div className="seg mini" role="radiogroup" aria-label="Building height">{(['real', 'peak'] as const).map((h) => <button key={h} type="button" role="radio" aria-checked={height === h} onClick={() => setHeight(h)}>{h === 'real' ? 'Real height' : 'Peak kW'}</button>)}</div>
              <Legend mode={mode} />
            </div>
          </div>
        )}
      </div>

      {scan && (
        <div className="city-tables">
          <div className="panel">
            <div className="panel-head"><h3>Freeze and melt, by building type</h3><small>{w?.label}</small></div>
            <table className="sched">
              <thead><tr><th scope="col">Type</th><th scope="col">Buildings</th><th scope="col">Tank</th><th scope="col">Peak cut</th><th scope="col">Freeze</th><th scope="col">Melt</th><th scope="col"><span className="vh">24-hour plan</span></th></tr></thead>
              <tbody>{kinds.map((p) => { const sp = spans(p.plan.frozen, w!.clock), n = scan.buildings.filter((b) => b.kind === p.kind).length; return (
                <tr key={p.kind}><th scope="row"><span className="kind">{icon(KIND_ICON[p.kind])}{PROFILES[p.kind].label}</span></th><td>{n}</td><td>{p.worth ? `${p.kwhPerM2} kWh/m²` : 'none'}</td><td>{p.worth ? `−${pct(p.base.peakKw, p.plan.peakKw)}%` : '—'}</td>
                  <td>{p.worth ? sp.freeze ?? '—' : '—'}</td><td>{p.worth ? sp.melt ?? '—' : '—'}</td>
                  <td><span className="mini-strip">{w!.clock.map((_, h) => <i key={h} style={{ background: ACTION_COLOR[p.worth ? actionAt(p, h) : 'idle'] }} />)}</span></td></tr>) })}</tbody>
            </table>
          </div>
          <div className="panel">
            <div className="panel-head"><h3>Biggest wins</h3><small>select one to fly there</small></div>
            {top.length ? <table className="wins">
              <thead><tr><th scope="col">Building</th><th scope="col">Floor</th><th scope="col">Peak</th><th scope="col">Cut</th><th scope="col">Tank</th></tr></thead>
              <tbody>{top.map((b) => <tr key={b.id} aria-selected={selected === b.id}><th scope="row"><button type="button" onClick={() => { setSelected(b.id); root.current?.querySelector('.city-stage')?.scrollIntoView({ block: 'nearest' }) }}>{placeName(b)}</button></th>
                <td>{num(b.floorM2)} m²</td><td>{num(b.peakKw)} kW</td><td>−{num(b.cutKw)} kW</td><td>{num(b.tankKwh)} kWh</td></tr>)}</tbody>
            </table> : <p className="muted empty">No tank pays off with this weather. Try Record heat.</p>}
          </div>
          <p className="city-src">Buildings © OpenStreetMap contributors (ODbL) · Basemap OpenFreeMap · Weather Open-Meteo · Load models trained on {PROFILE_SOURCE}. Simulated; not measured.</p>
        </div>
      )}
    </section>
  )
}

const kindFloor = (s: Scan, k: Kind) => s.buildings.reduce((a, b) => a + (b.kind === k ? b.floorM2 : 0), 0)
// What the district as a whole does this hour: the same thresholds the strip colors use.
const dAct = (s: Scan, h: number) => { const d = s.planKw[h] - s.baseKw[h]; return Math.abs(d) < s.basePeak * 0.004 ? 'idle' : d > 0 ? 'freeze' : 'melt' }
const ACTION_WORD = { freeze: 'Tanks freezing', melt: 'Tanks melting', idle: 'Tanks resting' } as const
const niceTop = (v: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(v, 1))); return (Math.ceil((v / p) * 2) / 2) * p }

function Legend({ mode }: { mode: ColorMode }) {
  const gray = <span className="lg"><i style={{ background: NOT_MODELED }} />Not modeled</span>
  if (mode === 'load' || mode === 'savings') return <div className="legend"><span className="lg ramp"><span>{mode === 'load' ? 'Low' : 'Small cut'}</span><i style={{ background: `linear-gradient(90deg, ${(mode === 'load' ? LOAD_RAMP : SAVE_RAMP).join(',')})` }} /><span>{mode === 'load' ? 'High kW' : 'Big cut'}</span></span>{gray}</div>
  if (mode === 'type') return <div className="legend">{TYPE_GROUPS.map((g) => <span key={g.label} className="lg"><i style={{ background: g.color }} />{g.label}</span>)}{gray}</div>
  return <div className="legend">{(['freeze', 'melt', 'idle'] as const).map((a) => <span key={a} className="lg"><i style={{ background: ACTION_COLOR[a] }} />{a === 'freeze' ? 'Freezing' : a === 'melt' ? 'Melting' : 'Resting'}</span>)}{gray}</div>
}

const SW = 320, SH = 124, SL = 2, SR = 58, ST = 8, SB = 20, SP = SW - SL - SR // building chart box, kW labels on the right
function BuildingCard({ b, scan, hour, onClose }: { b: Scan['buildings'][number]; scan: Scan; hour: number; onClose: () => void }) {
  const p = b.kind ? scan.plans[b.kind] : undefined, w = scan.weather
  const base = w.clock.map((_, h) => loadAt(b, p, h)), plan = w.clock.map((_, h) => loadAt(b, p, h, p?.worth))
  const [at, setAt] = useState<number | null>(null)
  const top = niceTop(Math.max(...base, 1)), X = (h: number) => SL + (h / 23) * SP, Y = (v: number) => ST + (1 - v / top) * (SH - ST - SB)
  const line = (v: number[]) => v.map((k, h) => `${X(h).toFixed(1)},${Y(k).toFixed(1)}`).join(' ')
  const sp = p && spans(p.plan.frozen, w.clock)
  return (
    <div className="glass bcard">
      <div className="bcard-top"><p className="kc-label">Selected building</p><button type="button" className="x" aria-label="Close building details" onClick={onClose}>{icon('M4 4l8 8M12 4l-8 8')}</button></div>
      <h3 className="kind">{b.kind ? icon(KIND_ICON[b.kind]) : null}{placeName(b)}</h3>
      <p className="muted">{b.kind ? PROFILES[b.kind].label : b.use === 'home' ? 'Home' : 'Not modeled'}{b.guessed ? ' (type guessed)' : ''} · {num(b.floorM2)} m² over {b.levels} floor{b.levels > 1 ? 's' : ''}{b.levelsGuessed ? ' (guessed)' : ''}{b.osm.startsWith('tile') ? null : <> · <a href={`https://www.openstreetmap.org/${b.osm}`} target="_blank" rel="noreferrer">OSM</a></>}</p>
      {p ? <>
        <p className="kc-big sm"><span>{num(b.peakKw)} kW</span><span className="arrow" aria-hidden="true">→</span><b>{num(b.peakKw - b.cutKw)} kW</b></p>
        <div className="spark-wrap">
          <svg className="spark" viewBox={`0 0 ${SW} ${SH}`} role="img" aria-label={`Load over the day: peak ${num(b.peakKw)} kW with no tank, ${num(b.peakKw - b.cutKw)} kW with the plan`}
            onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(23, Math.round((((e.clientX - r.left) / r.width) * SW - SL) / SP * 23)))) }} onPointerLeave={() => setAt(null)}>
            {[0, top / 2, top].map((v) => <g key={v}><line x1={SL} x2={SL + SP} y1={Y(v)} y2={Y(v)} className={v ? 'gl' : 'ax'} /><text x={SL + SP + 6} y={Y(v) + 4}>{num(v)}{v === top ? ' kW' : ''}</text></g>)}
            {[0, 6, 12, 18].map((h) => <text key={h} className="tx" x={X(h)} y={SH - 2}>{clockLabel(w.clock[h])}</text>)}
            <line x1={X(hour)} x2={X(hour)} y1={ST} y2={Y(0)} className="now" />
            <polyline points={line(base)} className="base" /><polyline points={line(plan)} className="plan" />
            <circle className="pt" cx={X(hour)} cy={Y(plan[hour])} r="3.5" />
            {at !== null && <><line x1={X(at)} x2={X(at)} y1={ST} y2={Y(0)} className="xh" /><circle className="pt b" cx={X(at)} cy={Y(base[at])} r="3" /><circle className="pt" cx={X(at)} cy={Y(plan[at])} r="3" /></>}
          </svg>
          {at !== null && <div className="spark-tip" style={{ left: `${(Math.min(Math.max(X(at), 60), SW - 60) / SW) * 100}%` }} aria-hidden="true">
            <span className="tip-k">{clockLabel(w.clock[at])}</span><b>{num(plan[at])} kW with the plan</b><span>{num(base[at])} kW with no tank</span></div>}
        </div>
        {p.worth ? <ul className="facts">
          <li><b>{num(b.tankKwh)} kWh</b> tank · {b.pcmM3.toFixed(1)} m³ of bio-PCM</li>
          {sp?.freeze && <li><i style={{ background: ACTION_COLOR.freeze }} />Freeze {sp.freeze}</li>}
          {sp?.melt && <li><i style={{ background: ACTION_COLOR.melt }} />Melt {sp.melt}</li>}
        </ul> : <p className="muted">No tank tomorrow: cooling is too small a share of this building's load to be worth shifting.</p>}
      </> : <p className="muted">ComStock covers commercial buildings only, so this one isn't modeled.</p>}
    </div>
  )
}
