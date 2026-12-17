import { clockLabel } from './format'

// A diagram of how much is frozen, not where: the solid core's width is the frozen share. Thicker packs are drawn wider.
export function TankView({ title, frozen, hour, clock, tempC, thickMm }: { title: string; frozen: number[] | null; hour: number; clock: number[]; tempC: number[]; thickMm: number }) {
  const s = frozen?.[hour + 1] ?? 0, d = s - (frozen?.[hour] ?? 0)
  const doing = d > 0.005 ? 'freezing' : d < -0.005 ? 'melting' : 'resting'
  const pw = 10 + thickMm * 0.6, gap = 6, W = 8 * (46 + gap)
  const x0 = (W - (8 * pw + 7 * gap)) / 2
  return (
    <figure className="tank panel">
      <figcaption className="panel-head"><span className="idx" aria-hidden="true">02</span><h2>{title}</h2></figcaption>
      <svg viewBox={`0 0 ${W} 300`} role="img" aria-label={`Tank ${Math.round(s * 100)}% frozen, ${doing}`}>
        <defs><linearGradient id="ice-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f4f9ff" /><stop offset="1" stopColor="#6fa9f2" /></linearGradient></defs>
        {Array.from({ length: 8 }, (_, i) => {
          const x = x0 + i * (pw + gap), core = s * (pw - 6)
          return <g key={i}>
            <rect className="pack" x={x} y={4} width={pw} height={292} rx={8} />
            {core > 0.5 && <rect className="ice" x={x + pw / 2 - core / 2} y={8} width={core} height={284} rx={5} />}
          </g>
        })}
      </svg>
      <div className="readout">
        <p className="big"><b>{Math.round(s * 100)}%</b> frozen</p>
        <p className="meta"><span className={'state ' + doing}>{doing}</span>{clockLabel(clock[hour])} · {Math.round(tempC[hour])} °C outside</p>
      </div>
    </figure>
  )
}
