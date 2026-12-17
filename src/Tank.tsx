import { clockLabel } from './format'
import { color, gauge } from './theme'

const W = 220, Y0 = 8, H = 284, TX = 84, TW = 60
const SEG = (H - (gauge.segments - 1) * gauge.gap) / gauge.segments
const segs = Array.from({ length: gauge.segments }, (_, i) => Y0 + H - (i + 1) * SEG - i * gauge.gap)

// Thermal Tank Gauge, a cutaway of the PCM tank: state of charge from 0% melted (bottom) to 100% frozen (top), lit in 5% segments.
export function TankView({ title, frozen, hour, clock, tempC }: { title: string; frozen: number[] | null; hour: number; clock: number[]; tempC: number[] }) {
  const s = frozen?.[hour + 1] ?? 0, d = s - (frozen?.[hour] ?? 0)
  const doing = d > 0.005 ? 'freezing' : d < -0.005 ? 'melting' : 'idle'
  const level = (1 - s) * H
  return (
    <figure className="tank panel">
      <figcaption className="panel-head"><h2>{title}</h2><small>{clockLabel(clock[hour])}</small></figcaption>
      <svg viewBox={`0 0 ${W} 300`} role="img" aria-label={`Tank ${Math.round(s * 100)}% frozen at ${clockLabel(clock[hour])}, ${doing}`}>
        <defs>
          <linearGradient id="gauge-g" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stopColor={color.freeze} /><stop offset="1" stopColor={color.freezeBright} /></linearGradient>
          <pattern id="ice-x" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(60)"><line x1="0" y1="0" x2="0" y2="7" stroke="#fff" strokeOpacity=".22" /></pattern>
          <clipPath id="gauge-clip"><rect className="gauge-fill" x={TX - 2} y={Y0} width={TW + 4} height={H} style={{ transform: `translateY(${level}px)` }} /></clipPath>
        </defs>
        {segs.map((y) => <rect key={y} className="gauge-seg" x={TX + 0.5} y={y + 0.5} width={TW - 1} height={SEG - 1} />)}
        <g clipPath="url(#gauge-clip)">{segs.map((y) => <g key={y}><rect x={TX} y={y} width={TW} height={SEG} fill="url(#gauge-g)" /><rect x={TX} y={y} width={TW} height={SEG} fill="url(#ice-x)" /></g>)}</g>
        <g className="gauge-scale">
          {gauge.ticks.map((t) => { const y = Y0 + H - (t / 100) * H; return <g key={t}><line x1={TX + TW + 6} x2={TX + TW + 14} y1={y} y2={y} /><text x={TX + TW + 20} y={y + 4}>{t}</text></g> })}
        </g>
        <text className="gauge-end" x={TX - 18} y={Y0 + 9} textAnchor="end">FROZEN</text>
        <text className="gauge-end" x={TX - 18} y={Y0 + H} textAnchor="end">MELTED</text>
        <g className="gauge-level" style={{ transform: `translateY(${Y0 + level}px)` }}>
          <line x1={TX - 6} x2={TX + TW + 6} y1="0" y2="0" />
          <path d={`M${TX - 6},0l-7,-4.5v9z`} />
        </g>
      </svg>
      <div className="readout">
        <p className="big"><b>{Math.round(s * 100)}%</b> frozen</p>
        <p className="meta"><span className={'state ' + doing}>{doing}</span>{Math.round(tempC[hour])} °C outside</p>
      </div>
    </figure>
  )
}
