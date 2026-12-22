# Meltline

**Which buildings should freeze tonight?** Freeze a tank while power is easy. Melt it when the heat hits.

[Hosted app](https://rushtanu14.github.io/meltline/) · [Validation data](docs/validation.md) · [Review and regression checks](docs/review.md) · [Record a demo](video/README.md)

For the version in this checkout, run the production preview below. Wait for **Offline replay ready** in the lab footer before disconnecting. The school, five downtowns, dated forecasts and both validation studies then work through a reload. A selectable 2D map replaces online tiles. Live weather, new city searches and 3D streets require connectivity.

On the hottest afternoons every air conditioner works hardest at the same time, and buildings and the grid hit their limits together. A tank of phase-change material (PCM) can store cold made at night and release it later. The hard part is **when**: a simple timer can create a new, higher peak of its own.

Meltline answers that for a whole downtown, then lets you zoom in on one building.

## City scan

Choose a downtown or search for a place. OpenStreetMap footprints within 450 m feed six Sacramento County building models. Meltline estimates cooling by type, adds the other loads, then simulates a schedule for each type and scales it to each building’s floor area. Choose **Record heat** for a repeatable comparison or **Tomorrow** for a forecast.

In the bundled Sacramento replay, the modeled daily maximum changes from **62.5 MW at 2 PM** to **46.6 MW at 2 AM** with 218.0 MWh of thermal storage. At the original 2 PM peak the planned load is 45.5 MW. Charging shifted the busiest hour. The hourly table compares the same instant across both plans. Advice uses the sum of all 24 hourly loads to distinguish peak reduction from electricity savings.

The snapshot has 175 footprints, including the State Capitol. Of the 156 modeled buildings, 116 have an assumed use. **Test the district assumptions** lets you change that use, vary missing floor counts and compare the estimates with the original result. Try a 10 MWh storage limit. The planner selects whole tanks to reduce the simultaneous district peak and compares the result with largest-building-first and uncapped storage. It checks all combinations for up to 12 eligible sites. Above that size it uses a greedy search, keeping the best of that result, largest-first and no installation. This is a capacity scenario, not a cost quote.

| Type | Peak cooling | Neural net, weeks never seen | Temperature line | Neural net, ten hottest days | Temperature line |
|---|---|---|---|---|---|
| Office | 19.4 W/m² | 11.1% | 20.4% | 7.4% | 17.2% |
| Retail | 39.1 W/m² | 10.6% | 18.2% | 6.6% | 15.2% |
| School | 33.2 W/m² | 11.0% | 20.9% | 9.5% | 16.0% |
| Hotel | 12.1 W/m² | 10.6% | 18.9% | 6.1% | 14.8% |
| Restaurant | 89.8 W/m² | 11.3% | 20.2% | 7.4% | 18.1% |
| Healthcare | 18.4 W/m² | 9.6% | 21.1% | 7.3% | 15.1% |

Error is CV RMSE on hours each model never saw. Warehouses are left out: ComStock gives them almost no cooling.

## Building lab

The lab zooms in on one Sacramento school, hour by hour:

1. **See the day.** It opens on September 6, 2022, the day California set its all-time record for electricity demand. A Sacramento school peaks at 282 kW at 2 PM.
2. **Try it yourself.** Test the naive timer and watch it rebound into a new 286 kW peak, or paint your own freeze and melt hours. A refused edit to an optimized plan keeps its exact targets. Valid edits replay the remaining hours from the new tank state.
3. **Apply Meltline's plan.** The schedule snaps into place, the curve shifts, and the peak drops to 215 kW (−24%). Hover any hour and the chart, schedule and tank gauge follow.
4. **Change the goal.** Compare three separate schedules. The 24% cut is for the daily peak. Help the grid cuts the school’s 4–9 PM peak by 44% and leaves its daily peak at 282 kW. Cut carbon minimizes cooling emissions.
5. **Make it live.** Switch to tomorrow's forecast in Perth, Buenos Aires, Singapore, Phoenix or Sacramento.

## Results

The same 35,000 sq ft school with an 800 kWh tank of bio-based PCM, on September 6, 2022:

| Plan | Highest hour | Highest hour, 4 to 9 PM | Cooling CO₂ |
|---|---|---|---|
| No tank | 282 kW | 269 kW | 972 kg |
| Usual timer (freeze from 9 PM, melt 4 to 9 PM) | **286 kW, worse than no tank** | 179 kW | 986 kg |
| Meltline, goal "lower my peak" | **215 kW (24% lower)** | 215 kW | 973 kg |
| Meltline, goal "help the grid" | 282 kW | **151 kW (44% lower)** | 959 kg |
| Meltline, goal "cut carbon" | 282 kW | 264 kW | **958 kg** |
| Meltline's plan when the day runs 2 °C hotter than forecast | 235 kW (no tank: 296 kW) | | |

These figures model one school. The peak plan raises cooling emissions slightly. The carbon plan reduces them by about 14 kg.

### Inspect both experiments

Use **How it works → Explore the validation results**. Each date displays the baseline and competing schedules.

- **Sacramento** used recorded weather across 41 held-out simulated school days. Median peak reduction was 18.0%. With the same optimizer, the neural network beat the temperature model 35 times, tied three times and lost three times. July 13 is its largest loss. See the [daily results](proof/out/holdout.json).
- **Orlando** used 720 hours of measured chilled-water demand and archived weather forecasts. Across 30 windows the simulated chiller’s median peak cut was 7.41% with the forecast plan, 7.28% with time-based demand, 0% with the capped timer and 13.10% with hindsight. The time-based model beat the forecast plan on 17 individual days. Only the cooling demand was metered. See [data, attribution and limitations](docs/validation.md).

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
- **Plan (not AI).** The freeze-and-melt plan comes from exact dynamic programming over 81 tank levels. A five-hour case matches brute force. A separate 5 mm, 200-interval case gives 214.0 kW against a 213.0 kW linear-program benchmark.
- **Physics.** Chiller efficiency falls as it gets hotter outside and as the fluid gets colder. PCM packs slow down as the frozen layer thickens. Material properties come from a 2026 ASME review (below).

## Run it

Use Node 24. The checked-in model, city data and evaluation results are sufficient for the app.

```sh
npm ci
npm run dev                    # http://127.0.0.1:5173/meltline/
npm run build
npm run preview                # production app, including offline support
```

### Verify a fresh checkout

```sh
npx playwright install chromium
npm run verify
python3 -B -m unittest discover -s proof -p test_metered.py
ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --prefix video/tools
npm test --prefix video/tools
```

Verification runs lint, strict type checks, coverage, the read-only solver and geometry checks, a production build and Playwright. It requires at least 80% coverage for statements, branches, functions and lines, and checks each production script against a 500 kB limit. Browser tests exercise the 3D renderer with a local basemap and simulate a connection loss after installation. See [the demo guide](video/README.md) for recording and caption checks. A system Chrome installation is needed for the recorder.

### Reproduce the model results

The following commands need [uv](https://docs.astral.sh/uv/). Fetch inputs once. Training and regeneration write files in `proof/out`. Review their diff before accepting changes.

```sh
./proof/fetch.sh
uv run proof/model.py
uv run proof/metrics.py
uv run proof/profiles.py
uv run proof/holdout.py --check
node proof/check.mjs                 # writes golden.json and local LP input
uv run proof/lp.py
python3 -B proof/metered.py --download --check
```

Use `uv run proof/holdout.py` to regenerate the school comparison deliberately. `node proof/save-cities.mjs --fresh` downloads and validates new geometry. Refreshing snapshots can change results. Recheck both peak hours and the building count before using a new pitch.

## How it's built

React, TypeScript and Vite, with hand-written SVG and plain CSS. The 3D map is MapLibre GL over OpenFreeMap’s dark style. Colors and heights change through feature state, so scrubbing the hour never re-draws the tiles. There is no server: the models, the replay days, a saved forecast and a building snapshot for each preset city are bundled, school and district planning run in separate workers with local recovery, and searches go straight from the browser to Open-Meteo and OpenStreetMap's Overpass servers. It's hosted on GitHub Pages. Design notes: [MVP](docs/1-MVP.md), [frontend](docs/2-FRONTEND.md), [backend](docs/3-BACKEND.md).

## Limits

- City scan: building types come from OpenStreetMap tags. Untagged commercial buildings are treated as offices and the app says so; homes and warehouses are shown in gray, not modeled.
- City scan: every building of a type shares one load shape scaled by floor area, fitted to Sacramento's climate. Floors are estimated when OpenStreetMap has no height.
- One building: a secondary school with a 156-ton air-cooled chiller, from NREL's ComStock simulations.
- The September 6, 2022 heat wave (47 °C) is hotter than any hour the model trained on (42.7 °C), and the app says so.
- The plan trusts the forecast. The "Forecast was 2 °C too low" switch shows what happens when it's wrong.
- The PCM packs use a simple one-dimensional melting model. A real tank would need testing.
- Grid carbon is known only for the two Sacramento days.

## Data and credits

- School loads: NREL, End-Use Load Profiles for the U.S. Building Stock, ComStock 2025 Release 2, building 39231 ([data.openei.org/submissions/4520](https://data.openei.org/submissions/4520)), CC BY 4.0
- Building-type loads: the same ComStock release, Sacramento County (G0600670) totals by building type, AMY2018, CC BY 4.0
- Buildings: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL, via Overpass
- Basemap: [OpenFreeMap](https://openfreemap.org/) and OpenMapTiles, drawn with [MapLibre GL JS](https://maplibre.org/) (BSD-3-Clause)
- City search: Open-Meteo geocoding
- Weather history and forecasts: [Open-Meteo](https://open-meteo.com/), CC BY 4.0
- Grid demand and carbon: [CAISO Today's Outlook](https://www.caiso.com/todays-outlook)
- PCM properties: Messenger et al., 2026, *Journal of Thermal Science and Engineering Applications* 18(12):120801, [doi.org/10.1115/1.4072008](https://doi.org/10.1115/1.4072008), CC BY 4.0

Built with help from Claude Code (Anthropic) and Codex (OpenAI) for coding, testing, writing and demo production. The code is MIT licensed. See the [data licenses](docs/validation.md#sources) for the meter study.
