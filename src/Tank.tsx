import { clockLabel } from './format'

// A diagram of how much is frozen, not where: the solid core's width is the frozen share. Thicker packs are drawn wider.
export function TankView({ title, frozen, hour, clock, tempC, thickMm }: { title: string; frozen: number[] | null; hour: number; clock: number[]; tempC: number[]; thickMm: number }) {
  const s = frozen?.[hour + 1] ?? 0, d = s - (frozen?.[hour] ?? 0)
  const doing = d > 0.005 ? 'freezing' : d < -0.005 ? 'melting' : 'resting'
  const pw = 10 + thickMm * 0.6, gap = 6, W = 8 * (46 + gap)
  const x0 = (W - (8 * pw + 7 * gap)) / 2
  return (
    <figure className="tank">
      <figcaption className="label">{title}</figcaption>
      <svg viewBox={`0 0 ${W} 110`} role="img" aria-label={`Tank ${Math.round(s * 100)}% frozen, ${doing}`}>
        {Array.from({ length: 8 }, (_, i) => {
          const x = x0 + i * (pw + gap), core = s * (pw - 6)
          return <g key={i}>
            <rect className="pack" x={x} y={4} width={pw} height={100} rx={5} />
            {core > 0.5 && <rect className="ice" x={x + pw / 2 - core / 2} y={8} width={core} height={92} rx={3} />}
          </g>
        })}
      </svg>
      <p className="readout"><b>{Math.round(s * 100)}% frozen</b> · {doing}<br />{clockLabel(clock[hour])} · {Math.round(tempC[hour])} °C outside</p>
    </figure>
  )
}
