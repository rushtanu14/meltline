# Meltline

**Beat the hottest day on the grid.** Freeze a tank while power is easy. Melt it when the heat hits.

**Try it:** https://rushtanu14.github.io/meltline/ (no sign-up, works offline after it loads)

On the hottest afternoons every air conditioner works hardest at the same time, and buildings and the grid hit their limits together. A tank of phase-change material (PCM) can store cold made at night and release it later. The hard part is **when**: a simple timer can create a new, higher peak of its own.

Meltline is an interactive simulator for that decision. It opens on a hero with a live preview of the record day over original thermal map art (rendered by `video/hero-art.mjs`), then:

1. **See the day.** It opens on September 6, 2022, the day California set its all-time record for electricity demand. A Sacramento school peaks at 282 kW at 2 PM.
2. **Try it yourself.** Test the naive timer and watch it rebound into a new 286 kW peak, or paint your own freeze and melt hours. Hours the physics refuses are hatched, with the reason.
3. **Apply Meltline's plan.** The schedule snaps into place, the curve shifts, and the peak drops to 215 kW (−24%). Hover any hour and the chart, schedule and tank gauge follow.
4. **Change the goal.** Minimize the building peak, help the grid (−44% during 4 to 9 PM), or cut carbon.
5. **Question it.** "Can I trust this?" separates the AI forecast from the non-AI optimizer, shows forecast error (MAE and RMSE with 95% intervals) on heat it never saw, and lists every assumption.
6. **Make it live.** Switch to tomorrow's forecast in Perth, Buenos Aires, Singapore, Phoenix or Sacramento.

## Results

The same 35,000 sq ft school with an 800 kWh tank of bio-based PCM, on September 6, 2022:

| Plan | Highest hour | Highest hour, 4 to 9 PM | CO₂ |
|---|---|---|---|
| No tank | 282 kW | 269 kW | 972 kg |
| Usual timer (freeze from 9 PM, melt 4 to 9 PM) | **286 kW, worse than no tank** | 179 kW | 986 kg |
| Meltline, goal "lower my peak" | **215 kW (24% lower)** | 215 kW | 973 kg |
| Meltline, goal "help the grid" | 282 kW | **151 kW (44% lower)** | 959 kg |
| Meltline, goal "cut carbon" | 282 kW | 269 kW | **958 kg** |
| Meltline's plan when the day runs 2 °C hotter than forecast | 235 kW (no tank: 296 kW) | | |

**Everything is simulated.** No lab or field measurements are used anywhere in the app.

## How the AI is used

- **Forecast (neural network).** A small network (11 weather and time inputs, layers of 32 and 16, 929 parameters) predicts the school's cooling electricity for each hour. It's trained in scikit-learn on a full year of the building simulated in 2018 weather, exported as JSON, and runs in the browser.
- **How good is it?** Error as a share of average demand (CV RMSE), on data it never saw:

  | Method | Weeks never seen | Ten hottest days |
  |---|---|---|
  | Same hour yesterday | 31.7% | 18.8% |
  | Straight line on temperature | 30.4% | 18.4% |
  | Boosted trees | **14.8%** | 13.7% |
  | **Meltline's neural net** | 16.4% | **12.8%** |

  Trees win in normal weeks; the net wins on extreme heat, which is what Meltline is for.
- **Plan (not AI).** The freeze-and-melt plan comes from exact dynamic programming over 81 tank levels. It's checked against brute force and lands within 1 kW of a separate linear-programming solver.
- **Physics.** Chiller efficiency falls as it gets hotter outside and as the fluid gets colder. PCM packs slow down as the frozen layer thickens. Material properties come from a 2026 ASME review (below).

## Run it

```bash
npm ci
npm run dev      # http://127.0.0.1:5173/meltline/
npm test         # predictor parity, golden numbers, physics limits, live fallback, app flow
npm run build
```

Rebuild the data and model from scratch (needs [uv](https://docs.astral.sh/uv/)):

```bash
./proof/fetch.sh && uv run proof/model.py && node proof/check.mjs && uv run proof/lp.py
```

## How it's built

React, TypeScript and Vite, with hand-written SVG and plain CSS. There is no server: the model, the replay days and a saved forecast for each city are bundled, the optimizer runs in a Web Worker, and the live forecast comes straight from Open-Meteo. It's hosted on GitHub Pages. Design notes: [MVP](docs/1-MVP.md), [frontend](docs/2-FRONTEND.md), [backend](docs/3-BACKEND.md).

## Limits

- One building: a secondary school with a 156-ton air-cooled chiller, from NREL's ComStock simulations.
- The September 6, 2022 heat wave (47 °C) is hotter than any hour the model trained on (42.7 °C), and the app says so.
- The plan trusts the forecast. The "Forecast was 2 °C too low" switch shows what happens when it's wrong.
- The PCM packs use a simple one-dimensional melting model. A real tank would need testing.
- Grid carbon is known only for the two Sacramento days.

## Data and credits

- School loads: NREL, End-Use Load Profiles for the U.S. Building Stock, ComStock 2025 Release 2, building 39231 ([data.openei.org/submissions/4520](https://data.openei.org/submissions/4520)), CC BY 4.0
- Weather history and forecasts: [Open-Meteo](https://open-meteo.com/), CC BY 4.0
- Grid demand and carbon: [CAISO Today's Outlook](https://www.caiso.com/todays-outlook)
- PCM properties: Messenger et al., 2026, *Journal of Thermal Science and Engineering Applications* 18(12):120801, [doi.org/10.1115/1.4072008](https://doi.org/10.1115/1.4072008), CC BY 4.0

Built with help from Claude Code (Anthropic) for code and writing. MIT licensed.
