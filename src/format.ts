export const clockLabel = (c: number) => `${c % 12 || 12} ${c < 12 ? 'AM' : 'PM'}`
export const num = (v: number) => Math.round(v).toLocaleString('en-US')

// Spans of hours where a plan freezes or melts, e.g. "3 AM to 10 AM".
export function spans(frozen: number[], clock: number[]) {
  const span = (dir: number) => {
    const hs = clock.flatMap((_, h) => ((frozen[h + 1] - frozen[h]) * dir > 0.005 ? [h] : []))
    return hs.length ? `${clockLabel(clock[hs[0]])} to ${clockLabel((clock[hs[hs.length - 1]] + 1) % 24)}` : null
  }
  return { freeze: span(1), melt: span(-1) }
}
