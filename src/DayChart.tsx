import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { isEvening, type Day } from './engine'
import { clockLabel, num } from './format'
import { useSize, useTween } from './motion'

export type PlanId = 'timer' | 'yours' | 'best'
export type Line = { id: 'none' | PlanId; name: string; kw: number[] | null }
export type Callout = { h: number; title: string; text: string }
const L = 44, R = 14, T = 22, B = 24

// Total building power by hour: the uncontrolled day dashed, the active schedule solid, and the load it moves shaded between them.
export function DayChart({ day, base, active, rows, ceiling, hour, hover, callout, onHover }: {
  day: Day; base: number[]; active: Line | null; rows: Line[]; ceiling: number; hour: number; hover: number | null; callout: Callout | null
  onHover: (h: number | null) => void
}) {
  const box = useRef<HTMLDivElement>(null), [W, H] = useSize(box, [720, 300])
  const [table, setTable] = useState(false)
  const tw = useTween([...base, ...(active?.kw ?? [])]), b = tw.slice(0, 24), a = active?.kw ? tw.slice(24) : null
  const PW = W - L - R, PH = H - T - B, top = Math.max(100, Math.ceil(ceiling / 50) * 50)
  const x = (h: number) => L + ((h + 0.5) * PW) / 24, y = (kw: number) => T + PH - (kw / top) * PH
  const ticks = Array.from({ length: top / 50 + 1 }, (_, i) => i * 50).filter((v) => v % (PH < 220 ? 100 : 50) === 0)
  const every = PW < 460 ? 6 : 3, evening = day.clock.flatMap((c, h) => (isEvening(c) ? [h] : []))
  const pts = (kw: number[]) => kw.map((v, h) => `${x(h)},${y(v)}`)
  const peakOf = (kw: number[]) => { const p = Math.max(...kw); return { kw: p, h: kw.indexOf(p) } }
  const pk = peakOf(a ?? b), tpk = peakOf(active?.kw ?? base)
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    onHover(Math.min(23, Math.max(0, Math.floor((((e.clientX - r.left) / r.width) * W - L) / (PW / 24)))))
  }
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (d) { e.preventDefault(); onHover(Math.min(23, Math.max(0, (hover ?? hour) + d))) }
  }
  const summary = [`Uncontrolled peaks at ${num(Math.max(...base))} kW`, active?.kw && `${active.name} peaks at ${num(tpk.kw)} kW at ${clockLabel(day.clock[tpk.h])}`].filter(Boolean).join('. ')
  const side = (h: number) => (x(h) > W - 220 ? 'left' : 'right')
  // The callout sits a few hours away from its spike, top-aligned, where the curve has usually dropped; on narrow charts it moves below.
  const inPlot = W >= 560, dx = Math.min(260, Math.max(60, (PW * 5) / 24)) * (callout && side(callout.h) === 'left' ? -1 : 1)
  const bandW = (evening.length * PW) / 24

  return (
    <figure className="chart panel">
      <figcaption className="panel-head">
        <h2>Building power</h2><small>kW · hour by hour</small>
        <div className="legend">
          <span><svg width="20" height="8" aria-hidden="true"><line className="l-none" x1="1" x2="19" y1="4" y2="4" /></svg>Uncontrolled</span>
          {active?.kw && <>
            <span><svg width="20" height="8" aria-hidden="true"><line className={'l-' + active.id} x1="1" x2="19" y1="4" y2="4" /></svg>{active.name}</span>
            <span><i className="sw a-freeze" aria-hidden="true" />Freezing adds</span>
            <span><i className={'sw a-' + active.id} aria-hidden="true" />Melting removes</span>
          </>}
          <button type="button" className="link" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Show chart' : 'View as table'}</button>
        </div>
      </figcaption>
      <div className="plot" ref={box}>
        {table ? <div className="table-wrap"><table>
          <caption>Building power by hour (kW), simulated</caption>
          <thead><tr><th scope="col">Hour</th><th scope="col">Outside</th>{rows.map((l) => <th scope="col" key={l.id}>{l.name}</th>)}</tr></thead>
          <tbody>{day.clock.map((c, h) => <tr key={h}><th scope="row">{clockLabel(c)}</th><td>{Math.round(day.tempC[h])} °C</td>{rows.map((l) => <td key={l.id}>{l.kw ? num(l.kw[h]) : '–'}</td>)}</tr>)}</tbody>
        </table></div> : <>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Building power by hour. ${summary}.`} tabIndex={0}
          onPointerMove={move} onPointerLeave={() => onHover(null)} onKeyDown={key} onBlur={() => onHover(null)}>
          <defs>
            <clipPath id="above-base"><path d={`M${x(0)},0L${pts(b).join('L')}L${x(23)},0Z`} /></clipPath>
            <linearGradient id="band-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#EF4444" stopOpacity=".16" /><stop offset=".55" stopColor="#F59E0B" stopOpacity=".05" /><stop offset="1" stopColor="#F59E0B" stopOpacity=".02" /></linearGradient>
            <clipPath id="below-base"><path d={`M${x(0)},${H}L${pts(b).join('L')}L${x(23)},${H}Z`} /></clipPath>
          </defs>
          {evening.length > 0 && <g className="band">
            <rect x={x(evening[0]) - PW / 48} y={T} width={bandW} height={PH} fill="url(#band-g)" />
            <line x1={x(evening[0]) - PW / 48} x2={x(evening[0]) - PW / 48 + (evening.length * PW) / 24} y1={T} y2={T} />
            <text x={x(evening[0]) - PW / 48 + 8} y={T + PH - 8}>{bandW > 150 ? '4–9 PM GRID STRAIN' : '4–9 PM'}</text>
          </g>}
          {ticks.map((v) => <g key={v} className="tick"><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
          {day.clock.map((c, h) => h % every === 0 && <text key={h} className="xlab" x={x(h)} y={H - 6} textAnchor="middle">{clockLabel(c)}</text>)}
          {a && <g aria-hidden="true">
            <path className="a-freeze" clipPath="url(#above-base)" d={`M${pts(b).join('L')}L${pts(a).reverse().join('L')}Z`} />
            <path className={'a-' + active!.id} clipPath="url(#below-base)" d={`M${pts(b).join('L')}L${pts(a).reverse().join('L')}Z`} />
          </g>}
          <line className="playhead" x1={x(hour)} x2={x(hour)} y1={T} y2={T + PH} />
          <polyline className="l-none" points={pts(b).join(' ')} />
          {a && <polyline className={'l-' + active!.id} points={pts(a).join(' ')} />}
          <g className="peak" aria-hidden="true">
            <circle cx={x(pk.h)} cy={y(pk.kw)} r="4" />
            {!callout && <text x={x(pk.h)} y={y(pk.kw) - 10} textAnchor={pk.h < 4 ? 'start' : pk.h > 19 ? 'end' : 'middle'}>PEAK {num(pk.kw)} kW</text>}
          </g>
          {callout && a && inPlot && <polyline className="leader" points={`${x(callout.h) + Math.sign(dx) * 5},${y(a[callout.h])} ${x(callout.h) + dx},${y(a[callout.h]) + 8}`} />}
          {hover !== null && <g className="cross" aria-hidden="true">
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + PH} />
            <circle className="d-none" cx={x(hover)} cy={y(b[hover])} r="4" />
            {a && <circle className={'d-' + active!.id} cx={x(hover)} cy={y(a[hover])} r="4.5" />}
          </g>}
        </svg>
        {callout && a && inPlot && <div className={'callout ' + side(callout.h)} style={{ left: x(callout.h) + dx, top: y(a[callout.h]) - 4 }} role="note">
          <b>{callout.title}</b>{callout.text}
        </div>}
        {hover !== null && <div className={'tip ' + side(hover)} style={{ left: x(hover) + (side(hover) === 'right' ? 14 : -14), top: T }}>
          <p><b>{clockLabel(day.clock[hover])}</b><span>{Math.round(day.tempC[hover])} °C outside</span></p>
          {rows.map((l) => <p key={l.id} className={l.id === active?.id ? 'on' : undefined}><i className={'sw s-' + l.id} aria-hidden="true" />{l.name}<b>{l.kw ? `${num(l.kw[hover])} kW` : '–'}</b></p>)}
        </div>}
        </>}
      </div>
      {callout && a && !inPlot && !table && <p className="callout below" role="note"><b>{callout.title}</b>{callout.text}</p>}
    </figure>
  )
}
