"""Weather features shared by model.py (the school) and profiles.py (the city scan's building types)."""
import json

import numpy as np

FEATURES = ["temp", "temp_mean3h", "temp_mean24h", "temp_mean72h", "wet_bulb", "solar", "sin24", "cos24", "sin12", "cos12", "weekend"]


def weather(path):
    h = json.load(open(path))["hourly"]
    return {k: np.array(v, float) for k, v in h.items() if k != "time"}, h["time"]


def features(w, first_weekday, add=0.0):
    """Row i is the clock hour starting at i. Weather is stamped at the END of the hour, hence the shift."""
    T, B, S = (np.roll(w[k], -1) for k in ("temperature_2m", "wet_bulb_temperature_2m", "shortwave_radiation"))
    T, B = T + add, B + add / 2
    mean = lambda x, k: np.convolve(np.r_[np.full(k - 1, x[:k].mean()), x], np.ones(k) / k, "valid")
    h = np.arange(len(T)) % 24
    a = 2 * np.pi * h / 24
    weekend = ((np.arange(len(T)) // 24 + first_weekday) % 7 >= 5).astype(float)
    return np.c_[T, mean(T, 3), mean(T, 24), mean(T, 72), B, S, np.sin(a), np.cos(a), np.sin(2 * a), np.cos(2 * a), weekend]
