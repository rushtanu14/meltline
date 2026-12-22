import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { score, type Day, type Goal, type Plan } from './engine'
import { radioKeys } from './radio'
import { clockLabel, num, spans } from './format'
import { reducedMotion, useSize, useTween } from './motion'

const REPO = 'https://github.com/rushtanu14/meltline'
const L = 6, R = 46, T = 30, B = 24 // preview plot margins in CSS px; kW labels sit on the right

type Props = { day: Day; plans: Partial<Record<Goal, Plan>> | null; onReplay: () => void }
const SECTIONS = [['city', 'City scan'], ['simulator', 'Building lab']] as const

// One slim sticky bar for the whole page; the link for the section on screen is marked current.
export function SiteNav() {
  const [on, setOn] = useState('top')
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setOn(e.target.id)), { rootMargin: '-45% 0px -50% 0px' })
    for (const id of ['top', 'city', 'simulator']) { const el = document.getElementById(id); if (el) io.observe(el) }
    return () => io.disconnect()
  }, [])
  return (
    <header className="site-nav">
      <a className="skip" href="#city">Skip to the city scan</a>
      <nav className="nav-in" aria-label="Meltline">
        <a className="wordmark" href="#top"><svg className="mark" width="14" height="17" viewBox="0 0 20 24" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="21" rx="4" fill="none" stroke="currentColor" strokeOpacity=".55" strokeWidth="2" /><rect className="core" x="6" y="8" width="8" height="11" rx="2" /></svg>Meltline</a>
        <div className="nav-links">
          {SECTIONS.map(([id, label]) => <a key={id} href={'#' + id} aria-current={on === id ? 'location' : undefined}>{label}</a>)}
          <a href={REPO + '#how-the-ai-is-used'} target="_blank" rel="noreferrer">Model notes</a>
        </div>
      </nav>
    </header>
  )
}

export function focusLab() {
  const lab = document.getElementById('simulator')
  lab?.querySelector<HTMLSelectElement>('.scenario')?.focus({ preventScroll: true })
  lab?.scrollIntoView?.({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
}

// The landing hero: the story on the left, a live preview of the record day on the right. Every number comes from the same engine as the simulator.
export function Hero({ day, plans, onReplay }: Props) {
  const id = useId(), plot = useRef<HTMLDivElement>(null), [W, H] = useSize(plot, [520, 210])
  const total = (kw: number[]) => kw.map((k, h) => k + day.otherKw[h])
  const none = score(day, day.coolKw), base = total(day.coolKw), best = plans?.peak ?? null, melt = best ? total(best.coolKw) : null
  const [mode, setMode] = useState<'none' | 'best'>('best')
  const [hour, setHour] = useState(() => base.indexOf(Math.max(...base)))
  const show = mode === 'best' && best ? best : none
  const [peak] = useTween([show.peakKw], 420)
  const cut = (from: number, to: number) => `−${Math.round(((from - to) / from) * 100)}%`
  const sp = best ? spans(best.frozen, day.clock) : null, range = (s?: string | null) => s?.replaceAll(' to ', '–') ?? '…'

  const top = Math.ceil(Math.max(...base) / 100) * 100, PW = W - L - R, PH = H - T - B
  const x = (h: number) => L + ((h + 0.5) * PW) / 24, y = (kw: number) => T + PH * (1 - kw / top)
  const pts = (kw: number[]) => kw.map((k, h) => `${x(h).toFixed(1)},${y(k).toFixed(1)}`).join(' ')
  const pick = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setHour(Math.max(0, Math.min(23, Math.floor(((e.clientX - r.left - L) / PW) * 24)))) }
  const step = (e: KeyboardEvent) => { const d = ({ ArrowLeft: -1, ArrowRight: 1, Home: -24, End: 24 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); setHour((h) => Math.max(0, Math.min(23, h + d))) } }

  const at = clockLabel(day.clock[hour])

  return (
    <section className="hero" id="top" aria-labelledby={id + 'h'}>
      <div className="hero-grid">
        <div className="hero-story">
          <p className="eyebrow">California record grid day · 116 °F Sacramento</p>
          <h1 id={id + 'h'}><span>Freeze the night.</span> <span className="h1-2">Shave the afternoon peak.</span></h1>
          <p className="lede">Store cold in a tank overnight, then release it when demand climbs. In this school simulation, Meltline cuts the daily power peak by {best ? cut(none.peakKw, best.peakKw).slice(1) : '…'}.</p>
          <div className="cta">
            <a className="cta-primary" href="#city">Scan a city in 3D<span className="cta-ic" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" /></svg></span></a>
            <button type="button" className="cta-ghost" onClick={() => { onReplay(); focusLab() }}>Open the building lab</button>
          </div>
          <details className="method">
            <summary>How it works</summary>
            <p>A neural network estimates the school’s cooling demand from weather and time. A separate optimizer schedules the tank hour by hour. Choose one goal at a time to lower the daily peak, the 4–9 PM peak or cooling emissions.</p>
            <p>The school loads come from NREL ComStock simulations. The replay reaches 47 °C, above the 43 °C training maximum. A real building and tank would need field tests.</p>
            <a href="#evidence">Explore the validation results</a>
          </details>
        </div>

        <figure className="artifact" aria-label="Preview of the record day">
          <div className="artifact-top">
            <span>Sacramento school model · Sept 6, 2022</span>
            <div className="seg mini" role="radiogroup" aria-label="Preview schedule" onKeyDown={radioKeys}>
              {(['none', 'best'] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} tabIndex={mode === m ? 0 : -1} onClick={() => setMode(m)}>{m === 'none' ? 'Uncontrolled' : 'Meltline plan'}</button>)}
            </div>
          </div>
          <div className="artifact-head">
            <span className="lbl">{mode === 'best' && best ? "Meltline's peak" : 'Uncontrolled peak'}</span>
            <b>{num(peak)}<small>kW</small></b>
            <span className={'delta' + (mode === 'best' && best ? ' on' : '')}>{best ? `−${num(none.peakKw - best.peakKw)} kW · ${cut(none.peakKw, best.peakKw)}` : '…'}</span>
          </div>
          <div ref={plot} className={'wave ' + mode} role="slider" tabIndex={0} aria-label="Hour of the day" aria-valuemin={0} aria-valuemax={23} aria-valuenow={hour}
            aria-valuetext={`${at}: uncontrolled ${num(base[hour])} kW${melt ? `, Meltline ${num(melt[hour])} kW` : ''}`} onPointerMove={pick} onPointerDown={pick} onKeyDown={step}>
            <svg width={W} height={H} aria-hidden="true">
              <defs>
                <clipPath id={id + 'below'}><path d={`M${x(0)},${y(0)} L${pts(base)} L${x(23)},${y(0)}Z`} /></clipPath>
                <clipPath id={id + 'above'}><path d={`M${x(0)},0 L${pts(base)} L${x(23)},0Z`} /></clipPath>
              </defs>
              {[100, 200, 300].filter((v) => v <= top).map((v) => <g key={v} className="grid-l"><line x1={L} x2={W - R + 6} y1={y(v)} y2={y(v)} /><text x={W - R + 10} y={y(v) + 4}>{v} kW</text></g>)}
              {[0, 6, 12, 18].map((h) => <text key={h} className="hx" x={x(h)} y={H - 6}>{clockLabel(day.clock[h])}</text>)}
              {melt && <>
                <polygon className="shaved" clipPath={`url(#${id}below)`} points={pts(base) + ' ' + pts(melt).split(' ').reverse().join(' ')} />
                <polygon className="added" clipPath={`url(#${id}above)`} points={pts(base) + ' ' + pts(melt).split(' ').reverse().join(' ')} />
              </>}
              <polyline className="ln warm" points={pts(base)} />
              {melt && <polyline className="ln cool" pathLength={1} points={pts(melt)} />}
              <circle className="dot warm" cx={x(hour)} cy={y(base[hour])} r="4" />
              {melt && <circle className="dot cool" cx={x(hour)} cy={y(melt[hour])} r="4" />}
            </svg>
            <div className="scrubber" style={{ left: x(hour), top: T, height: PH } as CSSProperties}><span>{at}</span></div>
          </div>
          <div className="h-readout">
            <span><i className="hsw warm" />Uncontrolled <b>{num(base[hour])} kW</b></span>
            <span><i className="hsw cool" />Meltline <b>{melt ? num(melt[hour]) : '…'} kW</b></span>
            <span>Tank <b>{best ? Math.round(best.frozen[hour + 1] * 100) : '…'}%</b> frozen</span>
          </div>
          <div className="tank-strip">
            <div className="bar" aria-hidden="true">{day.clock.map((_, h) => {
              const d = best ? best.frozen[h + 1] - best.frozen[h] : 0
              return <i key={h} className={(d > 0.005 ? 'f' : d < -0.005 ? 'm' : '') + (h === hour ? ' at' : '')} style={{ '--k': Math.min(1, Math.abs(d) * 7) } as CSSProperties} />
            })}</div>
            <div className="t-legend"><span className="f">Freezing {range(sp?.freeze)}</span><span className="m">Melting {range(sp?.melt)}</span></div>
          </div>
        </figure>
      </div>
    </section>
  )
}
