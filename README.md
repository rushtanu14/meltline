# Meltline

**Freeze a tank while the air is cool. Melt it through the heat wave.** Meltline predicts how much cooling a school will need from the weather, then works out which hours to freeze and melt a tank of phase change material (PCM) so the building and the grid don't hit their limit together.

Planned entry for [12 Days of AI](https://12-days-of-ai.devpost.com/), AI for Planet category. Solo build, about 30 hours, $0 to run.

**Status (Dec 17, 2026):** planning is finished and the core math is tested. The app has not been started.

## Read in this order

| File | What it settles |
|---|---|
| [docs/1-MVP.md](docs/1-MVP.md) | Who it's for, the 90-second demo, what's in, what's cut |
| [docs/2-FRONTEND.md](docs/2-FRONTEND.md) | Layout, components, states, colors, wording |
| [docs/3-BACKEND.md](docs/3-BACKEND.md) | Data, AI model, physics, optimizer, contracts, hosting |
| [docs/4-BUILD-PLAN.md](docs/4-BUILD-PLAN.md) | 16 tasks in order, with dates, hours and pass checks |
| [docs/5-SUBMISSION.md](docs/5-SUBMISSION.md) | Tester message, video script, Devpost draft, final checklist |

`proof/` is the working feasibility study. It downloads the real data, trains the model, runs the optimizer and writes the golden numbers the app must reproduce:

```bash
./proof/fetch.sh && uv run proof/model.py && node proof/check.mjs && uv run proof/lp.py
```

## The result to build around

Sacramento, September 6, 2022, the day California set its all-time record for electricity demand. A 35,000 sq ft high school with an 800 kWh tank:

| Plan | Highest hour | Highest hour, 4 to 9 PM |
|---|---|---|
| No tank | 282 kW | 269 kW |
| Simple timer (freeze flat out from 9 PM, melt 4 to 9 PM) | **286 kW, worse than no tank** | 179 kW |
| Meltline, goal "lower my peak" | **215 kW (24% lower)** | 215 kW |
| Meltline, goal "help the grid" | 282 kW | **151 kW (44% lower)** |

These are simulated results, not measurements from a real school.
