# How well do the schedules work?

## Sacramento school with known weather

Over 41 held-out 24-hour windows, the forecast schedule reduced simulated whole-school peak demand by a median of **18.0%** relative to no storage. The neural network beat a temperature regression 35 times, tied three times and lost three times. Select July 13 in the app to see the largest loss. The temperature model kept the peak 11.6 kW lower.

[Training and evaluation](../proof/holdout.py) use six blocks of 2018 ComStock data. The split excludes both the selected dates and the four hours of the previous standard-time day that start each window. Both forecasters use the recorded weather and the same estimate of noncooling load from the remaining training hours. This tests generalization to unseen blocks within a year. It does not measure weather forecast error or train strictly on earlier dates.

[The scheduling engine](../proof/holdout.mjs) starts each window with an empty 800 kWh thermal tank. It plans from estimated demand, then follows that schedule against held-out demand. The hindsight schedule knows the actual simulated demand in advance. Each [result](../proof/out/holdout.json) is labeled by the local date the window ends. After fetching the inputs as described in the [README](../README.md), run `uv run proof/holdout.py --check` to refit and compare all 41 rows.

## Florida classroom with a real cooling meter and archived forecasts

Meltline’s optimizer reduced the **simulated chiller peak** in 28 of 30 windows and tied in two. The median reduction was **7.41%**. The input was a real classroom’s hourly chilled-water meter. We simulated the electricity required by a hypothetical chiller and tank. This experiment cannot establish a reduction in metered electricity, a utility bill or emissions.

The [saved results](../proof/out/metered.json) contain 30 daily comparisons. Each row is labeled with the local start of a 24-hour window.

| Result | Value |
|---|---:|
| Hours evaluated | 720 |
| Local temperature mean absolute error | 1.53 °C |
| Thermal demand mean absolute error using only time and day type | 193.2 kW thermal |
| Thermal demand mean absolute error using forecast temperature as well | 152.9 kW thermal |
| Median chiller peak cut with forecast-based scheduling | 7.41% |
| Median cut with demand estimated by time and day type | 7.28% |
| Median cut with hindsight | 13.10% |
| Median chiller peak cut with a timer capped at 100 kW thermal | 0.00% |
| Median gap between forecast and hindsight peaks | 34.66 kW |
| Largest increase above the no-tank peak with forecast scheduling | 0 kW |

For the window starting July 7, the modeled chiller peak fell from 500.4 to 434.9 kW. The forecast plan tied the no-tank peak on July 3 and July 14. On July 14, the timer beat the forecast plan by 26.1 kW, and the time-based demand estimate did better still. July 26 had the largest gap to hindsight at 62.1 kW.

Better average demand predictions did not consistently yield a better schedule. Compared with the simpler time-based model, the forecast plan won ten windows, tied three and lost 17. The capped timer lowered the original peak on four days and raised it on one.

## Reproduce it

Run from the project root with Python 3.9 or later, a time zone database, curl and Node 24. The first command downloads about 99 MB to the ignored directory `proof/dl/metered/`. The other two commands run offline.

```sh
python3 -B proof/metered.py --download --check
python3 -B proof/metered.py --check
python3 -B -m unittest discover -s proof -p test_metered.py
```

The [Python script](../proof/metered.py) verifies input checksums before use. A missing forecast bracket or reading stops evaluation. The tests cover time alignment, missing inputs, training separation, storage carried across midnight and the timer’s charging limit. The full comparison test skips when the meter download is absent. Omit `--check` only to regenerate the tracked result after inspecting a change.

## Method and limits

1. **Meter.** We chose the Panther_education_Neal classroom for complete positive chilled-water readings during May–July 2017. The data set gives the site’s approximate location near Orlando, Florida. Its hourly thermal energy totals in kWh equal average thermal kW for that hour. We interpret local timestamps as hour starts and use Eastern daylight time throughout. There is no daylight saving transition in this interval.
2. **Forecast.** For each 9 PM local decision from July 1 through July 30 we use the Orlando airport KMCO GFS MOS run initialized at 12 UTC, 13 hours earlier. The [National Weather Service](https://marine.weather.gov/glossary.php?word=MOS) describes availability around 16 UTC, about nine hours before dispatch. The archive records the model cycle and valid time. Exact arrival times at the site are unknown. We interpolate between three-hour temperature forecasts from that same run and compare against the site’s hourly weather.
3. **Training.** We fit a separate temperature regression for each hour and weekday or weekend group using only May and June 2017. The reference predictor uses the training mean for that same group. This is a local test of scheduling on a second climate. The Sacramento school network predicts electrical cooling load, whereas this meter records thermal demand. Its results do not measure the Sacramento network’s transfer accuracy.
4. **Dispatch.** The [replay](../proof/metered.mjs) uses the application engine. Divide thermal demand by the engine’s temperature-dependent cooling coefficient to estimate chiller electricity. Both predictive plans use forecast air temperature for chiller efficiency. Only one uses it to predict thermal demand. The engine follows their targets on observed air temperature and metered thermal demand, limiting each move to what the tank and chiller allow. Hindsight knows the current 24 hours of actual weather and cooling demand. All four storage strategies and the no-tank baseline see the same realized load. Lighting and other electrical loads are excluded because the meter does not establish how campus cooling electricity is allocated.
5. **Assumptions.** Each strategy starts empty and carries its own final charge into the next window. All four emptied each evening in this sample. A separate test forces a nonzero carry. The assumptions are a 1,000 kW electrical chiller limit, 800 kWh thermal bio-PCM tank, 20 mm packs and 80 charge intervals. The timer freezes from 9 PM to 6 AM at up to 100 kW thermal, rests until 4 PM, then melts until 9 PM. This is a more conservative comparator than the lab’s unrestricted timer.
6. **Interpretation.** The median uses each window’s percentage change relative to that window’s no-tank peak. These are consecutive summer windows at one building. The chiller, control response and storage physics still need field testing. A site pilot would require the same plant’s chiller electricity, thermal output, tank state and baseline under comparable conditions.

## Sources

- Clayton Miller and coauthors, [The Building Data Genome Project 2](https://doi.org/10.1038/s41597-020-00712-x), Scientific Data 7, 368 (2020). The [pinned data repository](https://github.com/buds-lab/building-data-genome-project-2/tree/9b97ccbe90096aff42ed4fd6493bf7ae692d7118) supplies meter, weather and metadata files under its [CC BY-SA 4.0 license](https://github.com/buds-lab/building-data-genome-project-2/blob/9b97ccbe90096aff42ed4fd6493bf7ae692d7118/LICENSE). The derived data in `proof/out/metered.json` use [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes include selecting one site and interval, fitting local profiles, simulating dispatch and aggregating the comparison.
- NOAA National Weather Service forecast guidance via the [Iowa Environmental Mesonet MOS archive](https://mesonet.agron.iastate.edu/mos/). The [KMCO extraction](https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station=KMCO&model=GFS&year1=2017&month1=07&day1=01&year2=2017&month2=07&day2=31) contains the forecast cycles and valid times. Temperatures are converted from °F to °C.
