import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { isEvening, type Day, type Goal } from './engine'
import { clockLabel, num } from './format'

export type Line = { id: 'none' | 'yours' | 'best'; name: string; kw: number[] }
const W = 720, H = 310, L = 44, R = 12, T = 30, B = 28, PW = W - L - R, PH = H - T - B

// Total building power by hour, one line per plan, on one kW axis that starts at 0.
export function DayChart({ day, lines, hour, goal }: { day: Day; lines: Line[]; hour: number; goal: Goal }) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const top = Math.max(100, Math.ceil(Math.max(...lines.flatMap((l) => l.kw)) / 50) * 50)
  const x = (h: number) => L + ((h + 0.5) * PW) / 24, y = (kw: number) => T + PH - (kw / top) * PH
  const ticks = Array.from({ length: top / 50 + 1 }, (_, i) => i * 50).filter((v) => top <= 200 || v % 100 === 0)
  const evening = day.clock.flatMap((c, h) => (isEvening(c) ? [h] : []))
  const peakOf = (kw: number[]) => { const p = Math.max(...kw); return { kw: p, clock: day.clock[kw.indexOf(p)] } }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W
    setHover(Math.min(23, Math.max(0, Math.floor(((px - L) / PW) * 24))))
  }
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (d) { e.preventDefault(); setHover((h) => Math.min(23, Math.max(0, (h ?? hour) + d))) }
  }
  // The day's highest hour across every plan: the one spike that gets the peak colour.
  const spike = lines.map((l) => { const kw = Math.max(...l.kw); return { kw, h: l.kw.indexOf(kw) } }).reduce((a, b) => (b.kw > a.kw ? b : a))
  const summary = lines.map((l) => { const p = peakOf(l.kw); return `${l.name} peaks at ${num(p.kw)} kW at ${clockLabel(p.clock)}` }).join('. ')

  return (
    <figure className="chart panel">
      <figcaption className="panel-head"><span className="idx" aria-hidden="true">01</span><h2>Building power</h2><small>kW, hour by hour</small></figcaption>
      <div className="legend">
        {lines.map((l) => { const p = peakOf(l.kw); return (
          <span key={l.id}><svg width="22" height="10" aria-hidden="true"><line className={'l-' + l.id} x1="1" x2="21" y1="5" y2="5" /></svg>
            {l.name} <b>{num(p.kw)} kW</b> <small>at {clockLabel(p.clock)}</small></span>
        ) })}
        <button type="button" className="link" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Hide table' : 'View as table'}</button>
      </div>
      <div className="plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Building power by hour. ${summary}.`} tabIndex={0}
          onPointerMove={move} onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}>
          {goal === 'grid' && evening.length > 0 && <g className="band">
            <rect x={x(evening[0]) - PW / 48} y={T} width={(evening.length * PW) / 24} height={PH} />
            <line x1={x(evening[0]) - PW / 48} x2={x(evening[0]) - PW / 48 + (evening.length * PW) / 24} y1={T} y2={T} />
            <text x={x(evening[0]) - PW / 48 + 6} y={T + 14}>GRID PEAK 4–9 PM</text>
          </g>}
          {ticks.map((v) => <g key={v} className="tick"><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
          <text className="unit" x={L - 8} y={T - 10} textAnchor="end">kW</text>
          {day.clock.map((c, h) => h % 3 === 0 && <text key={h} className="xlab" x={x(h)} y={H - 8} textAnchor="middle">{clockLabel(c)}</text>)}
          <line className="playhead" x1={x(hour)} x2={x(hour)} y1={T} y2={T + PH} />
          {lines.map((l) => <polyline key={l.id} className={'l-' + l.id} points={l.kw.map((v, h) => `${x(h)},${y(v)}`).join(' ')} />)}
          <g className="peak" aria-hidden="true">
            <line x1={x(spike.h)} x2={x(spike.h)} y1={y(spike.kw) - 6} y2={y(spike.kw) - 14} />
            <circle cx={x(spike.h)} cy={y(spike.kw)} r="4" />
            <text x={x(spike.h)} y={y(spike.kw) - 19} textAnchor={spike.h < 6 ? 'start' : spike.h > 18 ? 'end' : 'middle'}>PEAK {num(spike.kw)} kW</text>
          </g>
          {hover !== null && <g className="cross">
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + PH} />
            {lines.map((l) => <circle key={l.id} className={'d-' + l.id} cx={x(hover)} cy={y(l.kw[hover])} r="4.5" />)}
          </g>}
        </svg>
        {hover !== null && <div className="tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <b>{clockLabel(day.clock[hover])}</b> · {Math.round(day.tempC[hover])} °C
          {lines.map((l) => <div key={l.id}>{l.name} <b>{num(l.kw[hover])} kW</b></div>)}
        </div>}
      </div>
      {table && <div className="table-wrap"><table>
        <caption>Building power by hour (kW), simulated</caption>
        <thead><tr><th scope="col">Hour</th><th scope="col">Outside</th>{lines.map((l) => <th scope="col" key={l.id}>{l.name}</th>)}</tr></thead>
        <tbody>{day.clock.map((c, h) => <tr key={h}><th scope="row">{clockLabel(c)}</th><td>{Math.round(day.tempC[h])} °C</td>{lines.map((l) => <td key={l.id}>{num(l.kw[h])}</td>)}</tr>)}</tbody>
      </table></div>}
    </figure>
  )
}
