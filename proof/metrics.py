# /// script
# requires-python = ">=3.12"
# dependencies = ["polars", "numpy", "scikit-learn"]
# ///
"""MAE and RMSE in kW, with 95% bootstrap intervals over test days, for the neural net on the same held-out splits as model.py.
Refits the cross-validation nets only; model.json is not touched. uv run proof/metrics.py"""
import json, os, warnings
import numpy as np
from school import net, school_data, test_masks

warnings.filterwarnings("ignore")
os.chdir(os.path.dirname(os.path.abspath(__file__)))
X, y, _ = school_data()
tests = test_masks(X)
card, out, rng = json.load(open("out/model.json"))["card"], {}, np.random.default_rng(0)
for name, te in tests.items():
    p = np.maximum(net().fit(X[~te], y[~te]).predict(X[te]), 0)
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
