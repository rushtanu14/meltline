# Meltline review and regression checks

This maps the 20 findings against revision `73cb527` to their checks. See [setup](../README.md#verify-a-fresh-checkout), [the two studies](validation.md) and [recording instructions](../video/README.md).

## Trace one calculation

1. Choose **Naive timer** on the record day. Charging adds to the other electrical loads at 9 PM. The daily maximum rises from 282 to 286 kW. Switch the chart to its table to see the same explanation.
2. Choose **Meltline**. [useLabPlans](../src/useLabPlans.ts) sends the day, tank and allowed goals to the [worker](../src/worker.ts). The [engine](../src/engine.ts) chooses an hourly sequence of tank levels. The UI accepts a plan only for the matching day and tank.
3. The peak drops to 215 kW. Focus 9 PM and press M. The empty tank cannot melt. The rejected edit leaves every optimized target in place. An accepted edit replays the remaining hours with the new charge.
4. Switch to **Help the grid**. The evening peak falls 44% but the daily maximum returns to 282 kW. That distinction also matters on the [district map](../src/CityScan.tsx), where many buildings can start charging together.

## What to rerun

The app suites live in [tests](../tests/). Browser checks use the production build in [demo.e2e.ts](../e2e/demo.e2e.ts). The recorder has [its own tests](../video/tests/recorder.mjs).

| # | Expected behavior | Regression coverage |
|---|---|---|
| 1 | A rejected edit preserves the optimized schedule and peak. | review, lab, physics, browser |
| 2 | Changing tank size invalidates stale results. A missing worker has a recovery path. | review, lab, browser |
| 3 | Each district maximum shows its own hour. The table compares simultaneous loads. | district-benefit, browser |
| 4 | Cooling and other demand use the same standard-time model clock. Labels stay local. | clocks, district-benefit |
| 5 | Unsupported weather gives a recoverable explanation. | clocks, city-flow, review |
| 6 | Electricity advice compares 24-hour totals. | review |
| 7 | Failed rehearsals and interrupted recordings preserve old takes. | recorder |
| 8 | Offline city changes retain real geometry. Empty responses offer retry. | city-flow, map, browser |
| 9 | Saved weather shows its date and can refresh on reconnect. | lab, city-flow, browser |
| 10 | Late search replies cannot replace newer results. | review, city-flow |
| 11 | Schedule descriptions split idle gaps and join adjacent hours over midnight. | lab |
| 12 | The solver integrates resistance across the changing layer depth. | physics, review, proof/check.mjs |
| 13 | Relation members form polygons with courtyards and disjoint parts. | geometry, city-map, map |
| 14 | Daily peak, evening peak and cooling emissions have separate scopes. | lab, browser, recorder preflight |
| 15 | A worker handles district planning, with local recovery on failure. | city-flow, offline, browser |
| 16 | A hidden carbon hint cannot widen the phone layout. | browser |
| 17 | Keyboard focus moves into the lab when opened. | lab, browser |
| 18 | Radio groups support arrow keys and a single Tab stop. | lab, city-flow, browser |
| 19 | The hourly table explains the timer rebound. | review, browser |
| 20 | The replay preview leaves the percentage visible. | browser |

## Before the next event

Run `npm run verify` and `npm test --prefix video/tools`. For a venue without reliable Wi-Fi, run the production preview, wait for **Offline replay ready**, then reload while offline. Select another city and check that its building count and hourly table appear. New searches, live weather and 3D streets still need a connection.

For a 90-second walkthrough, spend 30 seconds on the timer and optimized plan, 15 on the evening goal, 20 on the map and storage limit, and 25 on the validation results. Open July 14 in the Florida comparison. The timer beat the forecast plan that day. Ask first-time viewers which plan cut the daily peak, what the meter measured and what the neural network predicted. Record actual feedback before claiming a user study.
