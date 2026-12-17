import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { Mark } from './engine'
import { clockLabel } from './format'

const WORD = { 1: 'freeze', 0: 'idle', [-1]: 'melt' } as const
const LETTER = { 1: 'F', 0: '', [-1]: 'M' } as const

// The 24-hour tank sequencer. Click or drag paints the brush; clicking a cell that already has it clears it.
// Hovering a cell moves the shared hour, so the chart and the tank follow. `snap` replays the cells' snap-in when it changes.
export function Painter({ marks, brush, trimmed, clock, hour, snap, onMarks, onBrush, onHover, children }: {
  marks: Mark[]; brush: Mark; trimmed: (string | null)[]; clock: number[]; hour: number; snap: number
  onMarks: (m: Mark[]) => void; onBrush: (b: Mark) => void; onHover: (h: number | null) => void; children?: ReactNode
}) {
  const [focus, setFocus] = useState(0)
  const paint = useRef<Mark | null>(null), cells = useRef<(HTMLButtonElement | null)[]>([])
  const set = (h: number, m: Mark) => { if (marks[h] !== m) onMarks(marks.map((v, i) => (i === h ? m : v))) }
  const cellAt = (e: PointerEvent) => Number((document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-h]')?.getAttribute('data-h') ?? NaN)
  const down = (e: PointerEvent) => {
    const h = cellAt(e); if (Number.isNaN(h)) return
    ;(e.target as Element).releasePointerCapture?.(e.pointerId) // so a touch drag reaches the next cells
    paint.current = marks[h] === brush ? 0 : brush; set(h, paint.current); setFocus(h)
  }
  const move = (e: PointerEvent) => { const h = cellAt(e); if (Number.isNaN(h)) return; onHover(h); if (paint.current !== null) set(h, paint.current) }
  const stop = () => { paint.current = null }
  const key = (e: KeyboardEvent, h: number) => {
    const go = { ArrowRight: h + 1, ArrowLeft: h - 1, Home: 0, End: 23 }[e.key]
    const m = ({ f: 1, m: -1, i: 0, r: 0, Delete: 0, Backspace: 0 } as Record<string, Mark>)[e.key.length === 1 ? e.key.toLowerCase() : e.key]
    if (go !== undefined) { e.preventDefault(); const n = Math.min(23, Math.max(0, go)); setFocus(n); onHover(n); cells.current[n]?.focus() }
    else if (m !== undefined) { e.preventDefault(); set(h, m) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(h, marks[h] === brush ? 0 : brush) }
  }
  return (
    <div className="painter">
      <div className="brushes" role="group" aria-label="Brush">
        {([1, -1, 0] as Mark[]).map((b) => <button key={b} type="button" className={'brush b' + b} aria-pressed={brush === b} onClick={() => onBrush(b)}>
          {b === 1 ? <>Freeze <small>charge</small></> : b === -1 ? <>Melt <small>discharge</small></> : 'Idle'}</button>)}
      </div>
      {children}
      <div key={snap} className={'cells' + (snap ? ' snap' : '')} role="group" aria-label="Schedule, 9 PM to 9 PM. Arrow keys move, F freezes, M melts, I idles."
        onPointerDown={down} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={() => { stop(); onHover(null) }}>
        {marks.map((m, h) => (
          <button key={h} ref={(el) => { cells.current[h] = el }} type="button" data-h={h} tabIndex={h === focus ? 0 : -1} style={{ '--i': h } as CSSProperties}
            className={'cell m' + m + (trimmed[h] ? ' trimmed' : '') + (h === hour ? ' now' : '') + (h < 3 ? ' first' : h > 20 ? ' last' : '')} data-why={trimmed[h] ?? undefined}
            aria-label={`${clockLabel(clock[h])}, ${WORD[m]}${trimmed[h] ? `. ${trimmed[h]}` : ''}`} onKeyDown={(e) => key(e, h)} onFocus={() => onHover(h)} onBlur={() => onHover(null)}>
            {h % 3 === 0 && <span className="hr" aria-hidden="true">{clockLabel(clock[h]).replace(' ', '').toLowerCase()}</span>}
            <span aria-hidden="true">{LETTER[m]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
