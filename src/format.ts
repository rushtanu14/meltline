export const clockLabel = (c: number) => `${c % 12 || 12} ${c < 12 ? 'AM' : 'PM'}`
export const num = (v: number) => Math.round(v).toLocaleString('en-US')

// Only consecutive hours form a range. Midnight is consecutive to 11 PM.
export function spans(frozen: number[], clock: number[]) {
  const span = (dir: number) => {
    const runs: string[] = []
    const active = (h: number) => (frozen[h + 1] - frozen[h]) * dir > 0.005
    for (let h = 0; h < clock.length; h++) {
      if (!active(h)) continue
      const start = clockLabel(clock[h])
      while (h + 1 < clock.length && clock[h + 1] === (clock[h] + 1) % 24 && active(h + 1)) h++
      runs.push(`${start} to ${clockLabel((clock[h] + 1) % 24)}`)
    }
    return runs.join(', ') || null
  }
  return { freeze: span(1), melt: span(-1) }
}
