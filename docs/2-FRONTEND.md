# 2. Frontend plan

> Original design notes. The [current app guide](../README.md) covers the city scan, revised controls, two validation studies and offline replay. The former trust dialog has been replaced by How it works and the validation section.

React, Vite, TypeScript, plain CSS, hand-written SVG. No router, chart library, CSS framework or state library. One page.

## Layout

Desktop, 1280 px:

```
Meltline                          [Sept 6, 2022 v]  [Can I trust this?]
------------------------------------------------------------------------
Beat the hottest day on the grid.
Freeze the tank when power is easy. Melt it when the heat hits.
------------------------------------------------------------------------
 DAY CHART (about 2/3 width)                   |  TANK (about 1/3)
 kW                    No tank  282            |  [##][##][# ][# ]
 300 |          ___---___                      |  frozen 43%
 200 |__---~~~~~~~~~~~~~~~~~~~ Meltline 215    |  melting, 2 PM
     9PM   12   3AM   6    9   12   3PM  6  9  |  47 °C outside
------------------------------------------------------------------------
 YOUR PLAN  (Freeze) (Melt) (Rest)   [ ][ ][F][F][F][ ]...[M][M][M][ ]
 > play  ----------o---------------------------   [Show Meltline's plan]
------------------------------------------------------------------------
 GOAL  (Lower my peak) (Help the grid) (Cut carbon)
 No tank 282 kW   |   Your plan 286 kW   |   Meltline 215 kW
------------------------------------------------------------------------
 TANK SETTINGS  size / pack thickness / material   [ ] Forecast 2 °C too low
```

Phone, under 720 px: one column in the order chart, tank, painter, scores, goal, settings. The painter becomes two rows of 12 cells so each stays at least 24 px wide. Nothing scrolls sideways.

## Files

```
src/
  main.tsx  App.tsx  styles.css  format.ts
  engine.ts   types, physics, optimizer, plan following, predictor (proof/check.mjs runs this same file)
  live.ts     five cities, Open-Meteo forecast, saved fallback
  worker.ts   runs optimize off the main thread
  DayChart.tsx  Tank.tsx  Painter.tsx  Trust.tsx
proof/out/    model.json  days.json  forecasts.json  golden.json  (bundled into the app)
tests/        engine.test.ts  live.test.ts  app.test.tsx
```

## State

One `useReducer` in `App.tsx`. Everything else is derived.

```ts
type State = {
  dayId: string
  tank: Tank                 // default { capKwh: 800, thickMm: 20, mat: 'bio5' }
  goal: Goal                 // default 'peak'
  marks: (-1 | 0 | 1)[]      // 24 painted hours, all 0 at the start
  brush: -1 | 0 | 1
  revealed: boolean          // false until "Show Meltline's plan"
  hour: number               // playhead, 0 to 23
  playing: boolean
  warmer: boolean            // forecast 2 °C too low
}
```

- Changing the day clears `marks` and `revealed`. Changing the tank or goal keeps both.
- Your plan (`followMarks`) runs on the main thread. It's instant.
- `optimize` runs in the worker, about 85 ms each on this Mac. Each request carries an id, and late replies are dropped.

## Components

| Component | Props | Behavior |
|---|---|---|
| `DayChart` | day, yours, best, hour, goal | Lines for total building kW. Hover, focus or drag moves a crosshair and shows all values for that hour. The 4 to 9 PM band appears when the goal is "Help the grid". A "View as table" button shows the same data. |
| `Tank` | frozen, hour, tempC, thickMm | 8 packs in a row. Solid core width is the frozen share. Thicker packs are drawn wider. Caption gives percent, freezing/melting/resting, clock time and outside temperature. It's a diagram of how much is frozen, not where. |
| `Painter` | marks, brush, trimmed | 24 toggle cells. Click or drag paints the brush. Arrow keys move, `F` `M` `Space` set. Cells show F or M, not color alone. Trimmed cells are hatched and say why: "Tank already full" or "Nothing left to melt". |
| `Scores` | none, yours, best, goal | Three figures for the chosen goal, with the difference from no tank in words. "Your plan" and "Meltline" show a dash until used. |
| `Controls` | tank, goal, warmer | Size 200 to 1,600 kWh in steps of 100. Thickness 10, 20, 40, 60 mm. Material: bio-based, paraffin, ice. |
| `Trust` | model card, day | `<dialog>` with the error table, the trees comparison, the assumptions and the limits. |

## Chart rules

- One vertical axis, in kW, starting at 0. One point per hour.
- **No tank:** gray `#6B6B6B`, dashed, 2 px. **Your plan:** orange `#EB6834`, 2 px. **Meltline:** blue `#2A78D6`, 3 px. The orange and blue pass the color-blindness and contrast checks on white.
- Label each line at its peak with name and value. Label text stays dark; a short line sample carries the color.
- Never recolor a line when another one is hidden.

## Look

Precision Grid Telemetry: dark instrument panels on `#0B0F17`, hairline `#1E293B` borders, no shadows, 6px radius on cards and 4px on controls. Each accent has one meaning: amber to crimson (`#F59E0B` to `#EF4444`) is grid strain and afternoon heat, cyan (`#06B6D4`/`#22D3EE`) is freezing the tank, emerald (`#10B981`) is Meltline's verified reduction. Your plan is indigo `#818CF8` and thinner; no tank is dashed slate. Type is Geist with JetBrains Mono and tabular numbers for every reading. Tokens live in `src/theme.ts`, mirrored in `src/styles.css`. Dark mode only.

Motion: the playhead takes 12 seconds for a full day. Under `prefers-reduced-motion`, nothing autoplays and the scrubber still works.

## States

| State | What the user sees |
|---|---|
| Loading data | Page frame with "Loading the day" in the chart area |
| Optimizing | Button reads "Working it out"; the old plan stays on screen |
| Live forecast failed | "Couldn't reach the forecast. Showing one saved on [date]." |
| Outside trained range | "Hotter (or more humid) than anything this model trained on. Treat it as a rough estimate." |
| Little cooling needed (peak under 20 kW) | "Not much cooling needed here tomorrow. Try Perth." |
| Carbon unknown (live cities) | "Cut carbon" is disabled: "No grid carbon data for this city" |
| Data file broken | "Something went wrong loading the data. Reload to try again." |

## Words to use

| Place | Copy |
|---|---|
| Headline | Beat the hottest day on the grid. |
| Challenge | You have a tank. Pick the hours to freeze it and melt it. |
| Your plan is worse | Your plan peaks **4 kW higher** than having no tank. Freezing everything at 9 PM made a new peak. |
| Best plan, peak | Meltline freezes from 3 AM to 10 AM, then melts until evening. Peak down **67 kW**. |
| Goal: grid | 4 to 9 PM is when California's grid is tightest. Saving the tank until then cuts those hours by **118 kW**. |
| Goal: carbon | Power gets cleaner after sunrise here, so the tank freezes in the morning. The saving is small: **14 kg** on this day. |
| Thickness | Thicker packs melt more slowly. Cold gets trapped in the middle. |
| Label on every result | Simulated |

Build the numbers from results. Never hard-code them.

## Accessibility checks

Full flow by keyboard alone; visible focus; painter cells are buttons with labels such as "2 PM, melt"; score changes announced politely; text contrast at least 4.5:1; usable at 200% zoom and 375 px wide.
