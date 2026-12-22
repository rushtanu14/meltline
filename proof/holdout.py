# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "polars", "scikit-learn"]
# ///
"""Retrospective scheduling check. Use --check to compare with saved output."""
import argparse
import datetime as dt
import json
from pathlib import Path
import subprocess

import numpy as np
from school import net, school_data, test_masks

root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--check', action='store_true')
args = parser.parse_args()
X, cool, total = school_data()
other = total - cool

# The split uses the project's unseen summer weeks. Hold out the entire prior
# evening too, since each 24-hour schedule begins at 8 PM standard (9 PM local).
start = dt.date(2018, 1, 1)
hour = np.arange(8760)
day = hour // 24
selected = test_masks(X)["unseen_weeks"]
dates = np.unique(day[selected])
windows = dates[:, None] * 24 - 4 + np.arange(24)
train = ~selected
train[windows.flatten()] = False
assert len(dates) == 41 and np.unique(windows).size == 41 * 24
assert not train[windows].any() and not train[selected].any()

max_kw = json.loads((root / 'out/model.json').read_text())['maxKw']
assert np.all(np.isfinite(X)) and np.all((cool[windows] >= 0) & (cool[windows] <= max_kw))
predictor = net().fit(X[train], cool[train])
line = np.c_[np.ones(len(hour)), np.maximum(X[:, 0] - 16, 0)]
coef = np.linalg.lstsq(line[train], cool[train], rcond=None)[0]

# Forecast noncooling load from the training set only, separately by hour
# and weekday/weekend as in the live lab. Both forecasters use this same series.
group = (day % 7 >= 5).astype(int) * 24 + hour % 24
warm = (day >= 120) & (day < 304)
profile = np.array([other[train & warm & (group == g)].mean() for g in range(48)])
assert np.isfinite(profile).all()
def rows():
    for d, idx in zip(dates, windows, strict=True):
        yield dict(date=(start + dt.timedelta(days=int(d))).isoformat(),
            tempC=X[idx, 0].tolist(), coolKw=cool[idx].tolist(), otherKw=other[idx].tolist(),
            predictedOther=profile[group[idx]].tolist(),
            predictedNet=predictor.predict(X[idx]).clip(0, max_kw).tolist(),
            predictedLine=(line[idx] @ coef).clip(0, max_kw).tolist())

# The actual project engine plans from predictions, then follows its targets
# against the held-out load. Each schedule starts with an empty tank.
payload = json.dumps(dict(days=list(rows()), max=max_kw), allow_nan=False)
result = subprocess.run(['node', root / 'holdout.mjs'], input=payload, text=True,
                        stdout=subprocess.PIPE, check=True)
values = json.loads(result.stdout)
out = [{k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()} for row in values]
file = root / 'out/holdout.json'
if args.check:
    assert json.loads(file.read_text()) == out, 'Holdout results differ. Inspect before refreshing.'
else:
    file.write_text(json.dumps(out, indent=2) + '\n')
print(len(out), 'held-out windows. Median peak cut', np.median([r['net_reduction_pct'] for r in out]))
