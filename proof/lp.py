# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "scipy"]
# ///
"""Independent check: with thin packs the tank is never rate-limited, so a linear program must agree with the optimizer."""
import json, os
import numpy as np
from scipy.optimize import linprog

d = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "out/lp-input.json")))
need, cool, freeze, other = (np.array(d[k]) for k in ("need", "cool", "freeze", "other"))
A, b = [], []
for h in range(24):
    kw = np.zeros(49); kw[h], kw[24 + h] = 1 / freeze[h], -1 / cool[h]
    A.append(kw.copy()); b.append(d["max"] - need[h] / cool[h])
    kw[48] = -1; A.append(kw); b.append(-(need[h] / cool[h] + other[h]))
    s = np.zeros(49); s[: h + 1], s[24 : 25 + h] = 1, -1
    A += [s, -s]; b += [d["cap"], 0]
r = linprog(np.r_[np.zeros(48), 1], A, b, bounds=[(0, None)] * 24 + [(0, x) for x in need] + [(0, None)])
print(f"linear program {r.fun:.1f} kW, optimizer {d['dp']:.1f} kW"); assert abs(r.fun - d["dp"]) < 2
