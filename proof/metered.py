"""Independent stress test of Meltline dispatch on metered chilled water.

Python 3.9+, Node 24. See docs/validation.md for sources, attribution and limits.
"""
import argparse
import csv
import datetime as dt
import hashlib
import json
from pathlib import Path
import statistics as stats
import subprocess
import tempfile
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / 'dl' / 'metered'
OUT = ROOT / 'out' / 'metered.json'
METER = 'Panther_education_Neal'
LOCAL, UTC = ZoneInfo('America/New_York'), dt.timezone.utc
TRAIN = dt.datetime(2017, 5, 1, tzinfo=LOCAL)
START = dt.datetime(2017, 7, 1, 21, tzinfo=LOCAL)
HOUR = dt.timedelta(hours=1)
BASE = ('https://media.githubusercontent.com/media/buds-lab/building-data-genome-project-2/'
        '9b97ccbe90096aff42ed4fd6493bf7ae692d7118/data/')
MOS = ('https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station=KMCO&model=GFS'
       '&year1=2017&month1=07&day1=01&year2=2017&month2=07&day2=31')
SOURCES = {
    'meta.csv': (BASE + 'metadata/metadata.csv', '992d0b29f24f96ad4332bc4dbb534b7bdd7dd2689aad093f94e93068ecddca02'),
    'chilledwater.csv': (BASE + 'meters/raw/chilledwater.csv', '6a225cc78fb778f5b4bf0d4ebd34e3b544e20900776be2241c425dae07d0c119'),
    'weather.csv': (BASE + 'weather/weather.csv', 'a8189f1c6acdf3b9933a9e6354b8e7c1278cd56a7075929623a17565d44f04bd'),
    'kmco.csv': (MOS, 'ae62288896252ee6b3c8a12bd7542eddb7433b086ed067b9b68530a76d2c8792'),
}


def verify(path, expected):
    sha = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            sha.update(block)
    if sha.hexdigest() != expected:
        raise ValueError(f'{path.name} changed. Review the source before updating its digest.')


def download(cache):
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache) as temp:
        for name, (url, expected) in SOURCES.items():
            if not (cache / name).exists():
                part = Path(temp) / name
                subprocess.run(['curl', '-fsSL', '--max-time', '180', '--retry', '2', '-o', part, url], check=True)
                verify(part, expected)
                part.replace(cache / name)


def number(value, low, high):
    n = float(value)
    if not low <= n <= high:
        raise ValueError(f'Invalid measurement {value!r}')
    return n


def required(values, key):
    if key not in values:
        raise ValueError(f'missing observation or forecast for {key}')
    return values[key]


def read_inputs(cache):
    for name, (_, digest) in SOURCES.items():
        verify(cache / name, digest)
    with (cache / 'meta.csv').open() as f:
        meta = next(r for r in csv.DictReader(f) if r['building_id'] == METER)
        if (meta['site_id'], meta['timezone'], meta['chilledwater']) != ('Panther', 'US/Eastern', 'Yes'):
            raise ValueError('Unexpected meter or time zone')
    weather, readings, forecasts = {}, {}, {}
    with (cache / 'weather.csv').open() as f:
        for r in csv.DictReader(f):
            if r['site_id'] == 'Panther' and '2017-05' <= r['timestamp'][:7] <= '2017-07':
                weather[r['timestamp']] = number(r['airTemperature'], -10, 60)
    with (cache / 'chilledwater.csv').open() as f:
        rows = csv.reader(f)
        col = next(rows).index(METER)
        for r in rows:
            if r[0] in weather:
                t = dt.datetime.fromisoformat(r[0]).replace(tzinfo=LOCAL)
                readings[t] = (weather[r[0]], number(r[col], 0, 10000))
    with (cache / 'kmco.csv').open() as f:
        for r in csv.DictReader(f):
            cycle = dt.datetime.fromisoformat(r['runtime']).replace(tzinfo=UTC)
            valid = dt.datetime.fromisoformat(r['ftime']).replace(tzinfo=UTC)
            if r['station'] == 'KMCO' and r['model'] == 'GFS' and cycle.hour == 12:
                temp = (number(r['tmp'], -40, 140) - 32) * 5 / 9
                forecasts.setdefault(cycle, {})[valid] = temp
    return readings, forecasts


def forecast(start, forecasts):
    # Only use the morning cycle, initialized 13 hours before dispatch.
    cycle = dt.datetime.combine(start.date(), dt.time(12), tzinfo=UTC)
    start_utc = start.astimezone(UTC)
    if start_utc - cycle != 13 * HOUR:
        raise ValueError('Expected 9 PM Eastern daylight time')
    run = required(forecasts, cycle)
    temps = []
    for h in range(24):
        t = start_utc + h * HOUR
        offset = t.hour % 3
        earlier = t - offset * HOUR
        a = required(run, earlier)
        b = required(run, earlier + 3 * HOUR) if offset else a
        temps.append(a + offset * (b - a) / 3)
    return temps


def fit(readings):
    # Regress within each local hour and day type. Fixed training period ends June 30.
    groups = {}
    for h in range(61 * 24):
        t = TRAIN + h * HOUR
        groups.setdefault((t.weekday() >= 5, t.hour), []).append(required(readings, t))
    result = {}
    for key, values in groups.items():
        t_mean, q_mean = map(stats.mean, zip(*values))
        variance = sum((t - t_mean)**2 for t, _ in values)
        slope = sum((t - t_mean) * (q - q_mean) for t, q in values) / variance if variance else 0
        result[key] = t_mean, q_mean, slope
    return result


def dispatch(rows):
    run = subprocess.run(['node', ROOT / 'metered.mjs'], text=True, check=True,
                         input=json.dumps(rows, allow_nan=False), stdout=subprocess.PIPE)
    return json.loads(run.stdout)


def evaluate(inputs):
    readings, forecasts = inputs
    profile = fit(readings)
    rows, temp_errors, load_errors, profile_errors = [], [], [], []
    for n in range(30):
        start = START + 24 * n * HOUR
        wx = forecast(start, forecasts)
        row = dict(start=start.isoformat(), tempC=[], thermal=[], forecastC=wx, predicted=[], profile=[])
        for h, forecast_c in enumerate(wx):
            t = start + h * HOUR
            mean_c, mean_q, slope = profile[t.weekday() >= 5, t.hour]
            predicted = max(0, mean_q + slope * (forecast_c - mean_c))
            actual_c, actual_q = required(readings, t)
            row['predicted'].append(predicted)
            row['profile'].append(mean_q)
            row['tempC'].append(actual_c)
            row['thermal'].append(actual_q)
            temp_errors.append(abs(forecast_c - actual_c))
            load_errors.append(abs(predicted - actual_q))
            profile_errors.append(abs(mean_q - actual_q))
        rows.append(row)
    days = dispatch(rows)
    cuts, timer_cuts, profile_cuts, hindsight_cuts, gaps = [], [], [], [], []
    for day in days:
        base = day['baselineKw']
        if not base > 0:
            raise ValueError('No baseline peak')
        cuts.append(100 * (base - day['planKw']) / base)
        timer_cuts.append(100 * (base - day['timerKw']) / base)
        profile_cuts.append(100 * (base - day['profileKw']) / base)
        hindsight_cuts.append(100 * (base - day['hindsightKw']) / base)
        gaps.append(day['planKw'] - day['hindsightKw'])
    lower, higher = sum(c > 1e-6 for c in cuts), sum(c < -1e-6 for c in cuts)
    return {
        'meter': METER, 'station': 'KMCO', 'cycleUtc': '12:00', 'hours': len(load_errors),
        'scope': 'Measured chilled water. Hypothetical chiller and thermal storage. See docs/validation.md.',
        'temperatureMaeC': round(stats.mean(temp_errors), 3),
        'profileMaeKwThermal': round(stats.mean(profile_errors), 3),
        'forecastMaeKwThermal': round(stats.mean(load_errors), 3),
        'medianCutPct': round(stats.median(cuts), 3),
        'medianTimerCutPct': round(stats.median(timer_cuts), 3),
        'medianProfileCutPct': round(stats.median(profile_cuts), 3),
        'medianHindsightCutPct': round(stats.median(hindsight_cuts), 3),
        'medianGapKw': round(stats.median(gaps), 3),
        'worstIncreaseKw': round(max(0, max(d['planKw'] - d['baselineKw'] for d in days)), 3),
        'lower': lower, 'higher': higher, 'unchanged': len(days) - lower - higher,
        'days': [{k: round(v, 6) if isinstance(v, float) else v for k, v in day.items()} for day in days],
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--download', action='store_true', help='fetch missing public inputs (~99 MB)')
    parser.add_argument('--check', action='store_true', help='compare with saved results without writing')
    args = parser.parse_args()
    if args.download:
        download(CACHE)
    report = evaluate(read_inputs(CACHE))
    if args.check:
        if report != json.loads(OUT.read_text()):
            raise SystemExit('Metered validation changed. Inspect the inputs and engine.')
    else:
        OUT.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
    print(json.dumps({k: v for k, v in report.items() if k != 'days'}, indent=2))
