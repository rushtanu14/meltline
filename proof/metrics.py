# /// script
# requires-python = ">=3.12"
# dependencies = ["polars", "numpy", "scikit-learn"]
# ///
"""MAE and RMSE in kW, with 95% bootstrap intervals over test days, for the neural net on the same held-out splits as model.py.
Refits the cross-validation nets only; model.json is not touched. uv run proof/metrics.py"""
import json, os, warnings
import numpy as np, polars as pl
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings("ignore")
os.chdir(os.path.dirname(os.path.abspath(__file__)))
w = {k: np.array(v, float) for k, v in json.load(open("dl/wx2018.json"))["hourly"].items() if k != "time"}
T, B, S = (np.roll(w[k], -1) for k in ("temperature_2m", "wet_bulb_temperature_2m", "shortwave_radiation"))
mean = lambda x, k: np.convolve(np.r_[np.full(k - 1, x[:k].mean()), x], np.ones(k) / k, "valid")
a = 2 * np.pi * (np.arange(8760) % 24) / 24
X = np.c_[T, mean(T, 3), mean(T, 24), mean(T, 72), B, S, np.sin(a), np.cos(a), np.sin(2 * a), np.cos(2 * a), ((np.arange(8760) // 24) % 7 >= 5).astype(float)]
raw = pl.read_parquet("dl/school.parquet")
y = np.roll(raw["out.electricity.cooling.energy_consumption"].to_numpy().reshape(-1, 4).sum(1), -3)
day = np.arange(8760) // 24
peak = lambda v: v.reshape(-1, 24).max(1)
tests = {"unseen_weeks": np.isin(day // 7, range(2, 52, 5)) & (day >= 120) & (day < 304), "ten_hottest_days": np.isin(day, np.argsort(-peak(X[:, 0]))[:10])}
card, out, rng = json.load(open("out/model.json"))["card"], {}, np.random.default_rng(0)
for name, te in tests.items():
    p = np.maximum(make_pipeline(StandardScaler(), MLPRegressor(hidden_layer_sizes=(32, 16), alpha=1e-2, max_iter=600, early_stopping=True, random_state=0)).fit(X[~te], y[~te]).predict(X[te]), 0)
    t, e = y[te], p - y[te]
    cv = float(np.sqrt(np.mean(e**2)) / t.mean() * 100)
    assert abs(cv - card[name]["neural_net"]) < 0.05, f"{name}: refit CV RMSE {cv:.2f}% differs from model card {card[name]['neural_net']:.2f}%"
    days = e.reshape(-1, 24)  # resample whole days, so hours from one day stay together
    boot = rng.integers(0, len(days), (2000, len(days)))
    mae, rmse = np.abs(days)[boot].mean((1, 2)), np.sqrt((days**2)[boot].mean((1, 2)))
    out[name] = {"hours": int(te.sum()), "mean_kw": float(t.mean()), "mae_kw": float(np.abs(e).mean()), "mae_ci": np.percentile(mae, [2.5, 97.5]).tolist(),
                 "rmse_kw": float(np.sqrt(np.mean(e**2))), "rmse_ci": np.percentile(rmse, [2.5, 97.5]).tolist(), "cv_rmse": cv}
json.dump(out, open("out/metrics.json", "w"), indent=1)
print(json.dumps(out, indent=1))
