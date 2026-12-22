# 3. Backend plan

**There is no server.** The "backend" is a data pipeline you run once on your laptop, plus an engine that runs in the visitor's browser. That keeps the cost at $0, leaves no keys to leak, and means the demo works with the Wi-Fi off.

```
LAPTOP, once                              BROWSER, every visit
ComStock school loads ─┐                  model.json ─► predict ─┐
Open-Meteo 2018, 2022 ─┼► model.py ─►     days.json ────────────►├─► optimize (worker) ─► screen
CAISO grid data ───────┘   JSON files     Open-Meteo forecast ──►┘   followMarks
```

Everything here already works in `proof/`. The job during the event is to write it properly in TypeScript and match the golden numbers.

## Data sources

| Data | Source | Terms | Watch out for |
|---|---|---|---|
| School electricity, 15-minute | [NREL ComStock 2025 Release 2](https://data.openei.org/submissions/4520), building 39231 | CC BY 4.0, use their suggested citation | **Times are Eastern.** Shift 3 hours earlier for Sacramento. |
| Weather history and forecast | [Open-Meteo](https://open-meteo.com/) | CC BY 4.0, free for non-commercial use, no key | Stamps mark the **end** of an hour for solar |
| Grid demand and carbon | [CAISO Today's Outlook](https://www.caiso.com/todays-outlook) | Credit CAISO; read their terms before publishing | Blocks browser calls, so it must be bundled |
| PCM properties | [Messenger et al. 2026, ASME review](https://doi.org/10.1115/1.4072008), Tables 6 and 11 | CC BY 4.0 | Ice values are standard textbook numbers |

Two traps already found, so you don't hit them again:

1. A building listed under Sacramento may have been simulated with another county's weather. Filter on `in.as_simulated_nhgis_county_gisjoin`, not the plain county column.
2. ComStock 2025 Release 3 left out water heating in California. Its own notes say to use Release 2.

Building 39231 is a 35,000 sq ft secondary school with an air-cooled chiller (156 tons, design COP 2.5). It was chosen because it's quiet at night, busier on weekdays, and cooling is 68% of its peak hour.

## Contracts

```ts
type Goal = 'peak' | 'grid' | 'co2'
type Material = 'bio5' | 'wax6' | 'ice'
type Tank = { capKwh: number; thickMm: number; mat: Material }

// 24 hours, 9 PM to 9 PM local time. One step is 1 hour, so kW and kWh match.
type Day = {
  id: string; label: string; place: string
  source: 'replay' | 'forecast' | 'saved'
  clock: number[]; tempC: number[]; coolKw: number[]; coolKwPlus2C: number[]; otherKw: number[]
  co2gPerKwh: number[] | null      // null for live cities
}
type Plan = {
  frozen: number[]                 // 25 values, 0 to 1, starts at 0
  coolKw: number[]
  peakKw: number; peakClock: number; eveningKw: number; kwh: number; co2Kg: number | null
}

predictKw(model, x: number[]): number
optimize(day, tank, maxKw, goal): Plan
followMarks(day, tank, maxKw, marks): Plan       // a painted plan
followPlan(day, tank, maxKw, frozen): Plan       // a plan meeting different weather
loadLive(city): Promise<Day>                     // never rejects; returns 'saved' on failure
```

An hour is "trimmed" when it's painted freeze or melt but `frozen` changes by less than 0.005.

## AI model

A neural network with 11 inputs, hidden layers of 32 and 16, and 929 parameters. It predicts the school's cooling electricity for one hour. It's trained in scikit-learn, exported as JSON, and run by about 10 lines of TypeScript.

**Inputs, in order:** temperature now; trailing averages over 3, 24 and 72 hours; wet-bulb temperature; solar; sine and cosine of the hour on 24-hour and 12-hour cycles; weekend flag.

For the clock hour starting at `h`, use the weather stamped `h+1`. The hour of day is **standard time**. The output is clipped between 0 and 219.6 kW, the chiller's electrical limit.

**How well it works.** Error is CV(RMSE): typical miss as a share of average demand. Lower is better.

| Method | Weeks never seen (984 hours) | Ten hottest days, never seen (240 hours) |
|---|---|---|
| Same hour yesterday | 31.7% | 18.8% |
| Straight line on temperature | 30.4% | 18.4% |
| Boosted trees | **14.8%** | 13.7% |
| **Meltline's neural net** | 16.4% | **12.8%** |

Say it straight: trees win in normal weeks, the net wins on extreme heat, and extreme heat is what this is for. On the hottest days the net misses the daily peak by 9.1% on average. The final model trains on all of 2018.

## Tank physics

1. **Chiller efficiency.** `COP = 0.415 × (Te + 273.15) / (outside + 15 − Te)`. `Te` is 4 °C for normal cooling, and the melting point minus 8 °C when freezing. The 0.415 makes COP equal 2.5 at 35 °C. Hotter air means a worse COP, and so does making colder fluid.
2. **Tank speed.** Heat crosses a water film, then the layer that already changed phase:
   `kW = area × ΔT / (1/500 + layer/k) / 1000`, with `area = mass / (density × half thickness)`.
   Melting uses ΔT = 9.5 − melting point and the liquid k. Freezing uses ΔT = 5 and the solid k.
3. **One hour's electricity.** `(cooling needed − melt) / COP_normal + freeze / COP_freeze`.

| Material | Melts | Latent heat | Density | k liquid / solid |
|---|---|---|---|---|
| Bio-based PCM (PureTemp 4) | 5 °C | 187 kJ/kg | 880 | 0.15 / 0.25 |
| Paraffin PCM (A6) | 6 °C | 185 kJ/kg | 768 | 0.21 / 0.21 |
| Ice | 0 °C | 334 kJ/kg | 917 | 0.56 / 2.2 |

The default 800 kWh tank holds about 15,400 kg of PCM, or 17.5 m³ before packaging.

**Assumed, not sourced:** film coefficient 500 W/m²K, 9.5 °C average water loop, 5 °C freezing difference, 15 °C condenser and 3 °C evaporator differences. The engine exposes them in `ASSUMED`.

For either direction, integrate the resistance of the growing layer over the full hour. If the initial resistance is R and the resistance per unit change is B, the fraction moved x satisfies `R x + B x²/2 = A`, where A includes the one-hour duration. The engine uses the stable root `2A / (R + sqrt(R² + 2BA))`. The proof independently checks elapsed time from mean layer thickness. This establishes numerical consistency under the assumed law.

## Optimizer

The neural network estimates cooling demand. Dynamic programming selects a feasible path through discrete tank states.

- Split the tank's frozen share into 81 levels. For each hour, price every possible move. Physics rules out the rest.
- Work backwards from 9 PM to find the lowest-carbon path that stays under a kW cap.
- **Lower my peak:** binary-search the smallest cap that still has a path (16 rounds).
- **Help the grid:** same search, but the cap applies to 4 to 9 PM. Other hours may not exceed the no-tank peak.
- **Cut carbon:** no search. Stay under the no-tank peak and minimize carbon.
- The tank starts empty at 9 PM, so there's no free cooling. With no carbon data, minimize energy instead.

A five-hour case matches exhaustive search. The 5 mm benchmark uses 200 intervals and gets 214.0 kW against the linear program’s 213.0 kW. The default uses 20 mm packs and 80 intervals. The independent metered replay carries the exact final storage fraction into the next window.

## Golden numbers

800 kWh, 20 mm, bio-based PCM. The full set is in `proof/out/golden.json`.

| Case | Heat wave: peak / 4–9 PM / cooling CO₂ | Ordinary day: peak / 4–9 PM / cooling CO₂ |
|---|---|---|
| No tank | 282.0 / 269.4 / 972 kg | 194.6 / 192.1 / 313 kg |
| Timer | 285.6 / 178.6 / 986 | 286.3 / 123.9 / 329 |
| Goal: peak | 215.1 / 214.8 / 973 | 147.3 / 147.1 / 333 |
| Goal: grid | 282.0 / 151.0 / 959 | 194.6 / 101.3 / 309 |
| Goal: carbon | 282.0 / 264.4 / 958 | 194.6 / 192.1 / 305 |
| Goal: peak, 40 mm packs | 239.6 / 239.6 / 1,009 | 164.7 / 164.7 / 345 |
| 2 °C hotter than forecast: no tank → plan → perfect foresight | 296.4 → 234.9 → 228.4 | 212.3 → 164.8 → 160.8 |

On the ordinary day, the timer pushes the peak up 47%. Be fair about it: this timer freezes flat out from 9 PM, and a gentler one would do better.

## Live forecast

```
https://api.open-meteo.com/v1/forecast?latitude=-31.95&longitude=115.86
  &hourly=temperature_2m,wet_bulb_temperature_2m,shortwave_radiation
  &past_days=3&forecast_days=3&timezone=auto
```

- The window is 9 PM tonight to 9 PM tomorrow in that city. Use the city time zone, with a fixed offset for older snapshots. Display wall time and apply the grid window locally. Index the model’s time features, weekday and other loads in standard time. Reject clock changes, missing and repeated hours in the evaluation and lag window. The lab falls back to a dated preset when current weather is unsupported. The district reports invalid temperature inputs without running a plan.
- `past_days=3` supplies the 72-hour average. `otherKw` comes from the weekday and weekend profiles in `model.json`.
- For `coolKwPlus2C`, add 2 °C to every temperature and 1 °C to wet bulb, then predict again.
- Cities: Perth, Buenos Aires, Singapore, Phoenix, Sacramento. Live responses carry a time zone. For whole-hour daylight shifts the engine adjusts the model inputs while keeping the wall clock visible. Unsupported transitions fall back explicitly.
- Always label it "the same Sacramento school, placed in this city".
- Time out after 6 seconds, check for missing values, then fall back to the forecast saved for that city in `proof/out/forecasts.json`.

Tested December 17 for Perth: 186 kW with no tank, 154 kW with Meltline's plan.

## Hosting

Public GitHub repo, deployed to GitHub Pages by one Actions workflow: install, test, build, publish. Set Vite's `base` to `/<repo name>/`. The data files are bundled into the JavaScript, so nothing else needs a path.

The production service worker stores the replay assets locally. Live weather and city searches contact Open-Meteo. The map uses OpenFreeMap and Overpass. The schedule and school model run in the browser.

## Tests that must pass

1. `predictKw` matches the 4 parity rows.
2. Every golden number, within 0.1 kW or kg.
3. No plan ever exceeds the no-tank peak, for all materials, sizes, thicknesses and goals.
4. `loadLive` returns a saved day on timeout, bad JSON and missing values.
5. One app test: paint, reveal, change goal, scores update.

## City scan

- **Buildings** (`src/places.ts`, `src/district.ts`): presets read `proof/out/cities/<id>.json` (snapshots from `proof/save-cities.mjs`); a search asks all three Overpass servers at once and takes the first answer that parses as JSON (busy servers send HTML error pages with status 200). If none answers in 12 s, `CityMap` reads footprints and POIs out of the OpenFreeMap vector tiles instead.
- **Typing**: amenity, healthcare, tourism, shop, office, then the `building` tag. `yes` and `commercial` become offices marked as guessed. Floors come from `building:levels`, else height / 3.5 m, else a default per use.
- **Loads** (`proof/profiles.py` → `proof/out/types.json`): one MLP per type on ComStock Sacramento County totals, in W/m² of floor, with the same 11 inputs as the school model (`proof/feats.py`). Non-cooling load is a fixed weekday/weekend shape per type.
- **Plans**: loads, tank size and the chiller limit all scale linearly with floor area, so each type is optimized once at 1,000 m² and scaled per building (`tests/district.test.ts` checks this). The tank is the smallest of 0.04 / 0.08 / 0.14 / 0.22 kWh/m² that reaches 85% of the best cut; a type is skipped when the cut is under 5% of its peak.
- **Weather**: tomorrow's Open-Meteo forecast for the place (saved forecast for presets if offline), or the Sept 6, 2022 Sacramento record day (`proof/out/replay.json`).


## Runtime and replay

- `useLabPlans.ts` keeps a worker alive, coalesces rapid edits, and matches replies to the exact day and tank. Errors or timeouts fall back to local computation. Edited plans retain fractional targets, with overrides only for edited hours.
- `geometry.ts` joins relation segments, handles holes and deduplicates member ways. The map and tables share one set of footprints. Missing or unusable data produces an explicit retry state.
- `districtPlanner.ts` caches by weather and type. `allocation.ts` compares changes in simultaneous district load, including new charging peaks. Whole-site budgets use exhaustive selection through 12 eligible sites and a greedy comparison above that size.
- `vite.config.ts` fingerprints the production files. The service worker installs each release atomically and only caches same-origin build assets. Remote weather, city searches and basemap requests bypass it.
- `school.py` shares the clock alignment, training masks and estimator with training, metrics and the 41-window dispatch replay. The [meter replay](validation.md) fits a separate local model and tests the same engine.

## Production loading

The first screen loads the school simulator. When the map enters the viewport, `CityScan` starts district planning. Each preset has its own hashed data file. The service worker saves all five for offline city switching, while the page parses only the selected city. Offline replay uses the SVG map and skips downloading the WebGL renderer.

MapLibre distributes prebuilt scripts containing duplicate code. The production build compiles its main and worker entries together and shares modules across both. The version is pinned because [the build plugin](../vite.config.ts) uses the package’s TypeScript entry paths and class field semantics. When upgrading, run `npm run verify`. The [production tests](../e2e/build.e2e.ts) check script sizes, offline assets and a real hover target rendered from a local footprint. Third-party notices ship in `third-party-licenses.md`.
