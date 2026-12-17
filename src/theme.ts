// Precision Grid Telemetry tokens. styles.css mirrors `color` as CSS custom properties (kebab-case); tests/theme.test.ts keeps them in sync.
// Each accent has exactly one meaning: peak = grid strain and afternoon heat, freeze = charging the tank, optimized = Meltline's verified reduction.
export const color = {
  canvas: '#0B0F17',
  surface: '#0F1520',
  raised: '#151C29',
  hairline: '#1E293B',
  hairlineStrong: '#334155',
  ink: '#E2E8F0',
  ink2: '#94A3B8',
  ink3: '#7A8AA0', // 4.85:1 on raised, the darkest text that stays readable
  peak: '#F59E0B',
  peakHot: '#EF4444',
  freeze: '#06B6D4',
  freezeBright: '#22D3EE',
  optimized: '#10B981',
  manual: '#818CF8', // "Your plan": validated against optimized on surface (CVD ΔE 19.9)
  baseline: '#64748B', // "No tank": context gray, always dashed
} as const

export const radius = { card: 6, control: 4, chip: 2 } as const
export const space = { cardX: 24, cardY: 20, controlX: 12, controlY: 8, gap: 24 } as const
export const font = {
  sans: "'Geist Variable', ui-sans-serif, system-ui, sans-serif",
  mono: "'JetBrains Mono Variable', ui-monospace, Menlo, monospace", // with tabular-nums for every reading
} as const
export const focus = { width: 2, offset: 2, color: color.ink } as const

// Thermal Tank Gauge: 0% melted at the bottom to 100% frozen at the top, lit in 5% segments.
export const gauge = { segments: 20, gap: 3, ticks: [0, 25, 50, 75, 100] } as const

// Outside-air ramp: neutral until the afternoon heat, then amber to crimson. Offsets are shares of the day's range.
export const heatRamp = [[0, color.baseline], [0.5, color.ink2], [0.72, color.peak], [1, color.peakHot]] as const
