# /// script
# requires-python = ">=3.12"
# dependencies = ["polars", "numpy", "scikit-learn"]
# ///
"""Fit one cooling model per building type from NREL ComStock's Sacramento County totals, for the city scan.
Exports out/types.json (W per m² of floor) and out/replay.json (the Sept 6, 2022 weather as model inputs)."""
import datetime as dt, json, os, warnings
import numpy as np, polars as pl
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from feats import features, weather

warnings.filterwarnings("ignore")
os.chdir(os.path.dirname(os.path.abspath(__file__)))
CLASSES = {
    "office": ("Office", ["smalloffice", "mediumoffice", "largeoffice"]),
    "retail": ("Retail", ["retailstandalone", "retailstripmall"]),
    "school": ("School", ["primaryschool", "secondaryschool"]),
    "hotel": ("Hotel", ["smallhotel", "largehotel"]),
    "restaurant": ("Restaurant", ["quickservicerestaurant", "fullservicerestaurant"]),
    "health": ("Healthcare", ["hospital", "outpatient"]),
}  # ComStock's Sacramento warehouses use almost no cooling (0.0 W/m² peak), so the app treats them as uncooled.
M2 = 0.09290304
COOL, TOTAL = "out.electricity.cooling.energy_consumption.kwh", "out.electricity.total.energy_consumption.kwh"


def load(t):
    d = pl.read_csv(f"dl/cs_{t}.csv", columns=["timestamp", "floor_area_represented", COOL, TOTAL]).sort("timestamp")
    assert d.height == 35040, (t, d.height)
    # Same treatment as the school in model.py: four 15-minute rows per hour, then Eastern time to Sacramento time.
    hourly = lambda c: np.roll(d[c].to_numpy().reshape(-1, 4).sum(1), -3)
    return hourly(COOL), hourly(TOTAL), float(d["floor_area_represented"][0]) * M2


w18, _ = weather("dl/wx2018.json")
X = features(w18, 0)  # 2018-01-01 was a Monday
day, hod = np.arange(8760) // 24, np.arange(8760) % 24
dow = day % 7
month = np.array([(dt.date(2018, 1, 1) + dt.timedelta(int(d))).month for d in day])
warm = (month >= 5) & (month <= 10)
net = lambda: make_pipeline(StandardScaler(), MLPRegressor(hidden_layer_sizes=(32, 16), alpha=1e-2, max_iter=600, early_stopping=True, random_state=0))
err = lambda t, p: round(float(np.sqrt(np.mean((t - p) ** 2)) / t.mean() * 100), 1)
peak = lambda v: v.reshape(-1, 24).max(1)
tests = {"unseen_weeks": np.isin(day // 7, range(2, 52, 5)) & (day >= 120) & (day < 304), "ten_hottest_days": np.isin(day, np.argsort(-peak(X[:, 0]))[:10])}
sig = lambda a: [float(f"{v:.5g}") for v in np.ravel(a)]


def forward(m, x):
    a = (np.asarray(x) - m["mean"]) / m["scale"]
    for i, (W, b) in enumerate(zip(m["weights"], m["bias"])):
        a = a @ np.array(W) + np.array(b)
        a = np.maximum(a, 0) if i < len(m["weights"]) - 1 else a
    return float(np.clip(a[0], 0, m["maxW"]))


out = {}
for key, (label, members) in CLASSES.items():
    parts = [load(t) for t in members]
    area = sum(p[2] for p in parts)
    cool = sum(p[0] for p in parts) / area * 1000  # W/m²
    other = sum(p[1] - p[0] for p in parts) / area * 1000
    card = {}
    for name, te in tests.items():
        tr = ~te
        line = np.c_[np.ones(8760), np.maximum(X[:, 0] - 16, 0)]
        coef = np.linalg.lstsq(line[tr], cool[tr], rcond=None)[0]
        p = np.maximum(net().fit(X[tr], cool[tr]).predict(X[te]), 0)
        card[name] = {"neural_net": err(cool[te], p), "temperature_line": err(cool[te], line[te] @ coef)}
    fit = net().fit(X, cool)
    sc, mlp = fit[0], fit[-1]
    m = {"mean": sig(sc.mean_), "scale": sig(sc.scale_), "weights": [[sig(r) for r in W] for W in mlp.coefs_], "bias": [sig(b) for b in mlp.intercepts_], "maxW": round(float(cool.max()) * 1.2, 2)}
    summer = warm & (dow < 5)
    profile = [float(cool[summer & (hod == h)].mean()) for h in range(24)]
    m |= {"label": label, "members": members, "floorM2": round(area), "card": card, "summerPeakHour": int(np.argmax(profile)),
          "otherWeekday": [round(float(other[warm & (dow < 5) & (hod == h)].mean()), 2) for h in range(24)],
          "otherWeekend": [round(float(other[warm & (dow >= 5) & (hod == h)].mean()), 2) for h in range(24)],
          "peakW": round(float(cool.max()), 2), "parity": [{"x": X[k].tolist(), "w": 0.0} for k in (4000, 5200)]}
    for row in m["parity"]:
        row["w"] = round(forward(m, row["x"]), 4)
    out[key] = m
    print(f"{label:11} floor {area / 1e6:5.1f} M m²  peak {cool.max():5.1f} W/m² at {m['summerPeakHour']}:00  CV-RMSE net/line: weeks {card['unseen_weeks']['neural_net']}/{card['unseen_weeks']['temperature_line']}%  hot days {card['ten_hottest_days']['neural_net']}/{card['ten_hottest_days']['temperature_line']}%")

src = "NREL ComStock 2025 Release 2, AMY2018, Sacramento County (G0600670) totals by building type, CC BY 4.0"
json.dump({"source": src, "classes": out}, open("out/types.json", "w"), separators=(",", ":"))

# The record day as model inputs, so the city scan can replay it offline.
w22, t22 = weather("dl/wx2022.json")
f22 = features(w22, dt.date.fromisoformat(t22[0][:10]).weekday())
i = t22.index("2022-09-05T20:00")  # 20:00 standard = 21:00 on the clock in summer
s = slice(i, i + 24)
json.dump({"id": "replay", "label": "Sept 6, 2022: record heat", "clock": [(21 + k) % 24 for k in range(24)], "tempC": [round(float(v), 1) for v in f22[s][:, 0]],
           "wetBulbC": [round(float(v), 1) for v in f22[s][:, 4]], "rows": [[round(float(v), 4) for v in r] for r in f22[s]]}, open("out/replay.json", "w"), separators=(",", ":"))
print("types.json", os.path.getsize("out/types.json") // 1024, "KB; replay Tmax", round(float(f22[s][:, 0].max()), 1))
