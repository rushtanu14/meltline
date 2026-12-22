"""Shared inputs and estimator used by training, diagnostics and dispatch replay."""
from pathlib import Path

import numpy as np
import polars as pl
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from feats import features, weather

DL = Path(__file__).resolve().parent / "dl"


def school_data():
    raw = pl.read_parquet(DL / "school.parquet")

    def hourly(component):
        quarters = raw[f"out.electricity.{component}.energy_consumption"].to_numpy()
        # Convert totals in Eastern standard time to Sacramento standard time.
        return np.roll(quarters.reshape(-1, 4).sum(axis=1), -3)

    # January 1, 2018 was a Monday.
    X = features(weather(DL / "wx2018.json")[0], 0)
    return X, hourly("cooling"), hourly("total")


def test_masks(X):
    day = np.arange(len(X)) // 24
    hottest = np.argsort(-X[:, 0].reshape(-1, 24).max(axis=1))[:10]
    return {
        "unseen_weeks": np.isin(day // 7, range(2, 52, 5)) & (day >= 120) & (day < 304),
        "ten_hottest_days": np.isin(day, hottest),
    }


def net():
    return make_pipeline(StandardScaler(), MLPRegressor(
        hidden_layer_sizes=(32, 16), alpha=1e-2, max_iter=600,
        early_stopping=True, random_state=0))
