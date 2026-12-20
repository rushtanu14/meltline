import { useEffect, useRef, useState, type RefObject } from 'react'

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// Eases a list of numbers to new values over `ms` (ease-out cubic). A change in length, or reduced motion, jumps straight there.
export function useTween(target: number[], ms = 300) {
  const [now, setNow] = useState(target), from = useRef(target)
  const key = target.join()
  useEffect(() => {
    const a = from.current
    if (a.length !== target.length || reducedMotion() || typeof requestAnimationFrame !== 'function') { from.current = target; setNow(target); return }
    const t0 = performance.now()
    let raf = 0
    const step = () => {
      // One clock for start and progress: a rAF timestamp can predate t0, and a negative k flings the cubic far past the start.
      const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - (1 - k) ** 3
      from.current = target.map((b, i) => a[i] + (b - a[i]) * e); setNow(from.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return now.length === target.length ? now : target
}

// The element's size in CSS px, so an SVG can draw at 1:1 and keep its text at true size. Falls back where ResizeObserver is missing (tests).
export function useSize(ref: RefObject<HTMLElement | null>, fallback: [number, number]) {
  const [size, setSize] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => { const { width, height } = e.contentRect; if (width > 0 && height > 0) setSize([Math.round(width), Math.round(height)]) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}
