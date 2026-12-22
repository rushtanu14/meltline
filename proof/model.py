# /// script
# requires-python = ">=3.12"
# dependencies = ["polars", "numpy", "scikit-learn"]
# ///
"""Train the cooling-demand model, test it on heat it never saw, export model.json and days.json."""
import csv, datetime as dt, json, os, warnings
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from school import net, school_data, test_masks
from feats import FEATURES, features, weather

warnings.filterwarnings("ignore")
os.chdir(os.path.dirname(os.path.abspath(__file__)))
MAX_KW = 156.07 * 3.517 / 2.5  # chiller tons -> kW cooling -> kW electric at design COP


X, y, total = school_data()
day = np.arange(len(X)) // 24
trees = lambda: HistGradientBoostingRegressor(max_iter=300, learning_rate=0.06, random_state=0)
err = lambda t, p: float(np.sqrt(np.mean((t - p) ** 2)) / t.mean() * 100)
peak = lambda v: v.reshape(-1, 24).max(1)
card = {}
tests = test_masks(X)
for name, te in tests.items():
    tr = ~te
    line = np.c_[np.ones(8760), np.maximum(X[:, 0] - 16, 0)]
    coef = np.linalg.lstsq(line[tr], y[tr], rcond=None)[0]
    p = np.maximum(net().fit(X[tr], y[tr]).predict(X[te]), 0)
    card[name] = {"hours": int(te.sum()), "same_hour_yesterday": err(y[te], np.roll(y, 24)[te]), "temperature_line": err(y[te], line[te] @ coef),
                  "boosted_trees": err(y[te], np.maximum(trees().fit(X[tr], y[tr]).predict(X[te]), 0)), "neural_net": err(y[te], p),
                  "neural_net_daily_peak_error": float(np.mean(np.abs(peak(p) - peak(y[te])) / peak(y[te])) * 100)}
final, tree_final = net().fit(X, y), trees().fit(X, y)
predict = lambda x: np.clip(final.predict(x), 0, MAX_KW)

w22, t22 = weather("dl/wx2022.json")
wd22 = dt.date.fromisoformat(t22[0][:10]).weekday()
hod, dow, month = np.arange(8760) % 24, day % 7, np.array([(dt.date(2018, 1, 1) + dt.timedelta(int(d))).month for d in day])


def grid(date, kind):
    out = {}
    for r in list(csv.reader(open(f"dl/caiso_{date}_{kind}.csv")))[1:289]:
        out.setdefault(int(r[0][:2]), []).append(sum(float(v) for v in r[1:] if v) if kind == "co2" else float(r[3]))
    return {h: np.mean(v) for h, v in out.items()}


def build(id, label, date):
    prev = date - dt.timedelta(1)
    i = t22.index(f"{prev}T20:00")  # 20:00 standard = 21:00 on the clock in summer
    s, f = slice(i, i + 24), features(w22, wd22)
    other = [float((total - y)[(month == date.month) & (dow < 5) & (hod == (20 + k) % 24)].mean()) for k in range(24)]
    a, b = prev.strftime("%Y%m%d"), date.strftime("%Y%m%d")
    co2, dem = {d: grid(d, "co2") for d in (a, b)}, {d: grid(d, "demand") for d in (a, b)}
    keys = [(a, h) for h in (21, 22, 23)] + [(b, h) for h in range(21)]
    r = lambda v, n=1: [round(float(x), n) for x in v]
    return {"id": id, "label": label, "place": "Sacramento, CA", "source": "replay", "clock": [(21 + k) % 24 for k in range(24)], "tempC": r(f[s][:, 0]),
            "coolKw": r(predict(f[s])), "coolKwPlus2C": r(predict(features(w22, wd22, 2.0)[s])), "otherKw": r(other),
            "co2gPerKwh": r([co2[d][h] * 1000 / dem[d][h] for d, h in keys]), "treesKw": r(tree_final.predict(f[s]))}


days = [build("heatwave", "Sept 6, 2022: record heat", dt.date(2022, 9, 6)), build("ordinary", "July 13, 2022: ordinary summer day", dt.date(2022, 7, 13))]
warm = (month >= 5) & (month <= 10)
OTHER = [[round(float((total - y)[warm & m & (hod == h)].mean()), 1) for h in range(24)] for m in (dow < 5, dow >= 5)]  # by standard-time hour, for live mode
sc, mlp = final[0], final[-1]
model = {"features": FEATURES, "mean": sc.mean_.tolist(), "scale": sc.scale_.tolist(), "weights": [w.tolist() for w in mlp.coefs_], "bias": [b.tolist() for b in mlp.intercepts_],
         "activation": "relu", "maxKw": MAX_KW, "trainedTempC": [float(X[:, 0].min()), float(X[:, 0].max())], "trainedWetBulbC": [float(X[:, 4].min()), float(X[:, 4].max())],
         "otherKwWeekday": OTHER[0], "otherKwWeekend": OTHER[1], "highestTrainingKw": float(y.max()), "card": card, "parity": [{"x": X[k].tolist(), "kw": float(predict(X[k : k + 1])[0])} for k in (100, 4000, 4935, 6000)]}
json.dump(model, open("out/model.json", "w")); json.dump(days, open("out/days.json", "w"), indent=1)
print(json.dumps(card, indent=1)); print("parameters", sum(w.size for w in mlp.coefs_) + sum(b.size for b in mlp.intercepts_), "| training max", model["trainedTempC"][1], "C,", round(float(y.max())), "kW")
for d in days: print(d["id"], "Tmax", max(d["tempC"]), "net", max(d["coolKw"]), "net at +2C", max(d["coolKwPlus2C"]), "trees", max(d["treesKw"]), "co2", min(d["co2gPerKwh"]), max(d["co2gPerKwh"]))
