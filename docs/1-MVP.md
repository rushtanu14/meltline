# 1. MVP

> Original design notes. The [current app guide](../README.md) covers the city scan, revised controls, two validation studies and offline replay. The former trust dialog has been replaced by How it works and the validation section.

## Problem

On hot afternoons every air conditioner works hardest at the same time. On September 6, 2022, California's grid reached a record 52,061 MW, and the state sent a text alert asking people to cut back. Demand fell by more than 2,100 MW within five minutes ([CAISO](https://www.caiso.com/documents/summermarketperformancereportforseptember2022.pdf), [EIA](https://www.eia.gov/todayinenergy/detail.php?id=54039)). The IEA expects energy use for space cooling to more than triple by 2050 without efficiency action ([IEA](https://www.iea.org/reports/the-future-of-cooling)).

A tank of PCM can help: freeze it when demand is low, let it melt when demand is high. The hard part is **when**. A simple timer can create a new, higher peak of its own.

## User

A school facilities manager who has, or is considering, a storage tank and has to decide tonight what it should do tomorrow. They know their building. They don't write code or run energy models.

## The 90-second flow

1. **See the day.** The page opens on September 6, 2022. The school peaks at 282 kW at 2 PM.
2. **Try it yourself.** "You have a tank. Pick the hours to freeze and melt." The user paints 24 hour cells and sees their own peak.
3. **See Meltline's plan.** One button. The tank freezes and melts hour by hour, and the peak drops to 215 kW.
4. **Change the goal.** Lower my peak, help the grid, or cut carbon. The plan visibly changes.
5. **Question it.** "Can I trust this?" shows the test on the ten hottest days, held out of training.
6. **Make it live.** Switch to tomorrow's forecast for Perth, where it's summer during the hackathon.

**The moment to remember:** the judge tries to beat the heat wave by hand, then watches the plan do it.

## In the MVP

| # | Feature | Done when |
|---|---|---|
| F1 | Two replay days (record heat, ordinary summer day), bundled | Both load with the network off |
| F2 | AI cooling prediction in the browser | Matches Python on the 4 parity rows to 0.000001 kW |
| F3 | PCM tank: size, pack thickness, material | 20 mm to 40 mm packs moves the peak from 215 to 240 kW |
| F4 | Paint your own plan | Works by mouse, touch and keyboard; impossible hours are marked with the reason |
| F5 | Optimizer with 3 goals | Matches `proof/out/golden.json` to 0.1 kW |
| F6 | Animated tank and day chart | Scrubber, play and pause; no autoplay under reduced motion |
| F7 | "What if the forecast is 2 °C too low?" | Shows 235 kW against 296 kW with no tank |
| F8 | "Can I trust this?" panel | Shows held-out errors, the tree-model comparison and limits |
| F9 | Live forecast for 5 cities | Falls back to a saved forecast, labeled as saved |

## Only if everything above is done by January 4

An office and a hospital as extra buildings; a shareable link to a plan; CSV export.

## Cut, on purpose

Accounts, a server or database, a chatbot, dollar savings (rates vary too much to claim honestly), multi-day planning, dark mode, a map, real equipment control.

## Why it's original

- **Tested on heat it never saw.** The heat wave hit 47.3 °C. The training year stopped at 42.7 °C. A standard boosted-tree model got stuck at 169 kW. Meltline's small neural net kept climbing to 198 kW and was the most accurate model on the ten hottest held-out days.
- **Physics you can feel.** Melting slows as the liquid layer thickens. Doubling the pack thickness loses 37% of the benefit with the same amount of material. This comes from the PCM research behind the project.
- **It admits the trade-off.** Lowering the school's peak saves almost no carbon that day (973 kg against 972 kg), because California's grid is cleaner at midday than at night. The app shows this instead of hiding it.

**How it differs from Sunshift:** Sunshift moved household appliances into solar hours using numbers the user typed in. Meltline predicts demand with a trained model and schedules a physical tank whose speed depends on how much has melted. No Sunshift code is planned. If any gets reused, disclose it.

## Judging, 25% each

| Criterion | What earns it |
|---|---|
| Innovation and Creativity | Beat-the-heat-wave challenge; model tested beyond its training heat |
| Problem and Impact | Record grid day, real weather and grid data, a named user |
| Feasibility and Implementation | Live app, golden tests, optimizer confirmed by two independent methods |
| Presentation and Clarity | One page, one story, every number in plain words |

## Honest limits (these appear in the app)

- The school is a U.S. Department of Energy **simulated** building, not a metered one. The dataset's authors say California models overstate plug loads.
- The 2022 demand is a prediction. Nobody measured this building that day.
- The tank model is simplified. It ignores supercooling, heat leaks, pump power and partial refreezing.
- Carbon uses the grid's hourly average, not the exact plant that would switch off.
- No lab or field measurements are used anywhere in the app.
