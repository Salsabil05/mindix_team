"""Water-focused recommendation engine.

The datasets contain no recommendation *target*, so this module:

  1. enumerates every unique water configuration present in the dataset,
  2. runs the trained Water model on each configuration,
  3. normalises predictions into 0-1 scores (higher = better),
  4. ranks candidates according to the user's priority and explains the
     trade-offs versus the user's own configuration using the actual
     predicted values.

Priorities:
  * ``lowest_water``      — minimise mean combined water consumption
  * ``most_consistent``   — minimise variability (std) of water consumption

No value is invented: every number comes from the trained model.
"""
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402
from ml import predictor  # noqa: E402

WATER_METRIC = "Mean Combined Water (Site & Source, mL)"
WATER_STD = "Std Combined Water (Site & Source, mL)"
SITE_METRIC = "Mean Combined Water (Site, mL)"
SOURCE_METRIC = "Mean Combined Water (Source, mL)"
BILLION_METRIC = "Water Consumption of 1 Billion Prompts (Kiloliter)"

CONFIG_COLS = [
    "Size", "Hardware", "Host", "ContextWindow", "length", "Model",
    "Query Length",
    "GPUs Power Draw", "Non-GPUs Power Draw",
    "Max GPU Power Utilization", "Min GPU Power Utilization",
    "Non-GPU Power Utilization", "PUE",
    "WUE (Site)", "WUE (Source)",
]

PRIORITIES = {"lowest_water", "most_consistent"}

CANDIDATES = None  # DataFrame: config cols + water predictions + scores


def _minmax(s: pd.Series) -> pd.Series:
    lo, hi = s.min(), s.max()
    if hi == lo:
        return pd.Series(0.5, index=s.index)
    return (s - lo) / (hi - lo)


def _scores(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["water_score"] = 1 - _minmax(out[WATER_METRIC])
    out["consistency_score"] = 1 - _minmax(out[WATER_STD])
    return out


def build_candidates():
    """Enumerate unique dataset configs and predict water consumption."""
    global CANDIDATES
    _, env = common.load_datasets()

    uniq = env[CONFIG_COLS].drop_duplicates().reset_index(drop=True)
    uniq = uniq.dropna(subset=["Size", "Hardware", "Host", "Model"]).reset_index(drop=True)
    payloads = uniq.to_dict("records")

    water_preds = predictor.predict_batch("water", payloads)
    water_cols = predictor.MODELS["water"]["prep"]["target_cols"]

    df = uniq.copy()
    for i, c in enumerate(water_cols):
        df[f"water::{c}"] = water_preds[:, i]

    for c in [WATER_METRIC, WATER_STD, SITE_METRIC, SOURCE_METRIC, BILLION_METRIC]:
        df[c] = df[f"water::{c}"]

    CANDIDATES = _scores(df)
    return CANDIDATES


def _user_prediction(user_config: dict) -> dict:
    w = predictor.predict("water", user_config)
    return {f"water::{c}": v for c, v in w.items()} | {
        WATER_METRIC: w[WATER_METRIC],
        WATER_STD: w[WATER_STD],
        SITE_METRIC: w[SITE_METRIC],
        SOURCE_METRIC: w[SOURCE_METRIC],
        BILLION_METRIC: w[BILLION_METRIC],
    }


def _pct(new, old):
    if old in (None, 0):
        return None
    return round((new - old) / abs(old) * 100, 1)


def _liters(v_ml):
    """mL -> litres, for readable saving estimates."""
    return v_ml / 1000.0


def _explain(rec: dict, user: dict, priority: str) -> str:
    parts = []
    wm, um = rec[WATER_METRIC], user.get(WATER_METRIC)
    if wm is not None and um:
        d = _pct(wm, um)
        direction = "less" if d < 0 else "more"
        parts.append(
            f"{abs(d):.0f}% {direction} water per response "
            f"({wm:.1f} vs {um:.1f} mL)"
        )
        saving_l = _liters(um - wm)
        if saving_l > 0:
            parts.append(
                f"≈ {saving_l:.2f} L saved per response "
                f"(~{saving_l * 1e6 / 1000:.0f} kL per billion prompts)"
            )
    ws, us = rec[WATER_STD], user.get(WATER_STD)
    if ws is not None and us:
        d = _pct(ws, us)
        parts.append(
            f"{abs(d):.0f}% {'lower' if d < 0 else 'higher'} consumption variability "
            f"(std {ws:.1f} vs {us:.1f} mL)"
        )
    site_d = _pct(rec[SITE_METRIC], user.get(SITE_METRIC))
    src_d = _pct(rec[SOURCE_METRIC], user.get(SOURCE_METRIC))
    if site_d is not None:
        parts.append(f"site water {'↓' if site_d < 0 else '↑'}{abs(site_d):.0f}%")
    if src_d is not None:
        parts.append(f"source water {'↓' if src_d < 0 else '↑'}{abs(src_d):.0f}%")
    if priority == "most_consistent" and not parts:
        return "Most stable predicted water consumption among candidates."
    return "; ".join(parts) if parts else "Comparable predicted water footprint."


def recommend(user_config: dict, priority: str = "lowest_water", top_k: int = 5) -> dict:
    """Rank dataset configurations by water consumption for the given priority."""
    if priority not in PRIORITIES:
        raise ValueError(f"Unknown priority '{priority}'. Allowed: {sorted(PRIORITIES)}")
    if CANDIDATES is None:
        build_candidates()

    user_pred = _user_prediction(user_config)

    user_row = {c: user_config.get(c) for c in CONFIG_COLS}
    user_row.update(user_pred)
    user_row["is_user_config"] = True

    df = CANDIDATES.copy()
    df["is_user_config"] = False
    all_rows = pd.concat([df, pd.DataFrame([user_row])], ignore_index=True)
    scored = _scores(all_rows)

    if priority == "lowest_water":
        scored["final_score"] = scored["water_score"]
    else:  # most_consistent
        scored["final_score"] = scored["consistency_score"]

    scored = scored.sort_values("final_score", ascending=False).reset_index(drop=True)
    scored["rank"] = np.arange(1, len(scored) + 1)

    top = scored.head(top_k)
    user_rank = int(scored.index[scored["is_user_config"]][0]) + 1

    results = []
    for _, r in top.iterrows():
        config = {c: (None if pd.isna(r[c]) else r[c]) for c in CONFIG_COLS}
        results.append(
            {
                "rank": int(r["rank"]),
                "config": config,
                "scores": {
                    "water": round(float(r["water_score"]), 4),
                    "consistency": round(float(r["consistency_score"]), 4),
                    "final": round(float(r["final_score"]), 4),
                },
                "predictions": {
                    "water::Mean Combined Water (Site & Source, mL)": float(r[WATER_METRIC]),
                    "water::Mean Combined Water (Site, mL)": float(r[SITE_METRIC]),
                    "water::Mean Combined Water (Source, mL)": float(r[SOURCE_METRIC]),
                    "water::Std Combined Water (Site & Source, mL)": float(r[WATER_STD]),
                    "water::Water Consumption of 1 Billion Prompts (Kiloliter)": float(r[BILLION_METRIC]),
                },
                "is_user_config": bool(r["is_user_config"]),
                "explanation": _explain(r.to_dict(), user_pred, priority),
            }
        )

    return {
        "priority": priority,
        "user_rank": user_rank,
        "total_candidates": int(len(scored)),
        "recommendations": results,
    }
