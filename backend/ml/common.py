"""Shared feature engineering for the three Keras models.

The two source CSVs share the same row order (verified on the common key
columns), so the ``Model`` column from the performance file is joined onto
the environment file by position. ``Model`` is a genuine dataset column and
is required to distinguish the ~82 evaluated AI models.
"""
import os
import re

import joblib
import numpy as np
import pandas as pd

DATA_DIR = "data"
PERF_CSV = f"{DATA_DIR}/master_environmental_dataset_X_Y_performance.csv"
ENV_CSV = f"{DATA_DIR}/master_environmental_dataset_X_Y_environment.csv"

# ---------------------------------------------------------------------------
# Column definitions
# ---------------------------------------------------------------------------

CAT_COLS = ["Size", "Hardware", "Host", "length", "Model"]

PERF_NUM_COLS = ["ContextWindow", "Query Length", "GPUs Power Draw"]

ENERGY_NUM_COLS = [
    "ContextWindow",
    "Query Length",
    "GPUs Power Draw",
    "Non-GPUs Power Draw",
    "Max GPU Power Utilization",
    "Min GPU Power Utilization",
    "Non-GPU Power Utilization",
    "PUE",
]

WATER_NUM_COLS = ENERGY_NUM_COLS + ["WUE (Site)", "WUE (Source)"]

PERF_TARGETS = [
    "First AnswerToken (s)",
    "MedianFirst Chunk (s)",
    "MedianTokens/s",
    "P95First Chunk (s)",
    "P95Tokens/s",
    "P5First Chunk (s)",
    "P25First Chunk (s)",
    "P75First Chunk (s)",
    "P5Tokens/s",
    "P25Tokens/s",
    "P75Tokens/s",
]

ENERGY_TARGETS = [
    "Mean Combined Energy (Wh)",
    "Mean Max Energy (Wh)",
    "Mean Min Energy (Wh)",
    "Std Combined Energy (Wh)",
    "Std Max Energy (Wh)",
    "Std Min Energy (Wh)",
    "Energy Consumption of 1 Billion Prompts (MWh)",
    "Energy Consumption of 50 Billion Prompts (MWh)",
    "Energy Consumption of 100 Billion Prompts (MWh)",
]

WATER_TARGETS = [
    "Mean Combined Water (Site & Source, mL)",
    "Mean Combined Water (Site, mL)",
    "Mean Combined Water (Source, mL)",
    "Mean Max Water (Site & Source, mL)",
    "Mean Max Water (Site, mL)",
    "Mean Max Water (Source, mL)",
    "Mean Min Water (Site & Source, mL)",
    "Mean Min Water (Site, mL)",
    "Mean Min Water (Source, mL)",
    "Std Combined Water (Site & Source, mL)",
    "Std Max Water (Site & Source, mL)",
    "Std Min Water (Site & Source, mL)",
    "Water Consumption of 1 Billion Prompts (Kiloliter)",
    "Water Consumption of 50 Billion Prompts (Kiloliter)",
    "Water Consumption of 100 Billion Prompts (Kiloliter)",
]

# Display metadata consumed by the API / frontend
TARGET_META = {
    "performance": {
        "First AnswerToken (s)": {"unit": "s", "label": "First Answer Token"},
        "MedianFirst Chunk (s)": {"unit": "s", "label": "Median First Chunk"},
        "MedianTokens/s": {"unit": "tokens/s", "label": "Median Tokens/s"},
        "P95First Chunk (s)": {"unit": "s", "label": "P95 First Chunk"},
        "P95Tokens/s": {"unit": "tokens/s", "label": "P95 Tokens/s"},
        "P5First Chunk (s)": {"unit": "s", "label": "P5 First Chunk"},
        "P25First Chunk (s)": {"unit": "s", "label": "P25 First Chunk"},
        "P75First Chunk (s)": {"unit": "s", "label": "P75 First Chunk"},
        "P5Tokens/s": {"unit": "tokens/s", "label": "P5 Tokens/s"},
        "P25Tokens/s": {"unit": "tokens/s", "label": "P25 Tokens/s"},
        "P75Tokens/s": {"unit": "tokens/s", "label": "P75 Tokens/s"},
    },
    "energy": {
        "Mean Combined Energy (Wh)": {"unit": "Wh", "label": "Mean Combined Energy"},
        "Mean Max Energy (Wh)": {"unit": "Wh", "label": "Mean Max Energy"},
        "Mean Min Energy (Wh)": {"unit": "Wh", "label": "Mean Min Energy"},
        "Std Combined Energy (Wh)": {"unit": "Wh", "label": "Std Combined Energy"},
        "Std Max Energy (Wh)": {"unit": "Wh", "label": "Std Max Energy"},
        "Std Min Energy (Wh)": {"unit": "Wh", "label": "Std Min Energy"},
        "Energy Consumption of 1 Billion Prompts (MWh)": {"unit": "MWh", "label": "Energy / 1B prompts"},
        "Energy Consumption of 50 Billion Prompts (MWh)": {"unit": "MWh", "label": "Energy / 50B prompts"},
        "Energy Consumption of 100 Billion Prompts (MWh)": {"unit": "MWh", "label": "Energy / 100B prompts"},
    },
    "water": {
        "Mean Combined Water (Site & Source, mL)": {"unit": "mL", "label": "Mean Combined Water (Site & Source)"},
        "Mean Combined Water (Site, mL)": {"unit": "mL", "label": "Mean Combined Water (Site)"},
        "Mean Combined Water (Source, mL)": {"unit": "mL", "label": "Mean Combined Water (Source)"},
        "Mean Max Water (Site & Source, mL)": {"unit": "mL", "label": "Mean Max Water (Site & Source)"},
        "Mean Max Water (Site, mL)": {"unit": "mL", "label": "Mean Max Water (Site)"},
        "Mean Max Water (Source, mL)": {"unit": "mL", "label": "Mean Max Water (Source)"},
        "Mean Min Water (Site & Source, mL)": {"unit": "mL", "label": "Mean Min Water (Site & Source)"},
        "Mean Min Water (Site, mL)": {"unit": "mL", "label": "Mean Min Water (Site)"},
        "Mean Min Water (Source, mL)": {"unit": "mL", "label": "Mean Min Water (Source)"},
        "Std Combined Water (Site & Source, mL)": {"unit": "mL", "label": "Std Combined Water (Site & Source)"},
        "Std Max Water (Site & Source, mL)": {"unit": "mL", "label": "Std Max Water (Site & Source)"},
        "Std Min Water (Site & Source, mL)": {"unit": "mL", "label": "Std Min Water (Site & Source)"},
        "Water Consumption of 1 Billion Prompts (Kiloliter)": {"unit": "kL", "label": "Water / 1B prompts"},
        "Water Consumption of 50 Billion Prompts (Kiloliter)": {"unit": "kL", "label": "Water / 50B prompts"},
        "Water Consumption of 100 Billion Prompts (Kiloliter)": {"unit": "kL", "label": "Water / 100B prompts"},
    },
}


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

_DATASETS = None


def load_datasets():
    """Return (perf_df, env_df_with_model). Cached after first call."""
    global _DATASETS
    if _DATASETS is not None:
        return _DATASETS
    # resolve paths relative to the project root (backend/ml/common.py -> ../..)
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    perf_path = os.path.join(root, DATA_DIR, os.path.basename(PERF_CSV))
    env_path = os.path.join(root, DATA_DIR, os.path.basename(ENV_CSV))
    perf = pd.read_csv(perf_path, low_memory=False)
    env = pd.read_csv(env_path, low_memory=False)
    # numeric coercion for mixed-type columns
    for c in PERF_TARGETS:
        perf[c] = pd.to_numeric(perf[c], errors="coerce")
    env["Model"] = perf["Model"].values
    _DATASETS = (perf, env)
    return _DATASETS


def parse_context_window(series):
    """'400k' -> 400000, '1m' -> 1000000, '33k' -> 33000."""
    def _parse(v):
        if pd.isna(v):
            return np.nan
        s = str(v).strip().lower()
        m = re.match(r"^([\d.]+)\s*([km]?)$", s)
        if not m:
            return np.nan
        num = float(m.group(1))
        mult = {"": 1, "k": 1e3, "m": 1e6}[m.group(2)]
        return num * mult
    return series.map(_parse).astype(float)


# ---------------------------------------------------------------------------
# Feature building
# ---------------------------------------------------------------------------

def _encode_categoricals(df, cat_levels):
    """One-hot encode CAT_COLS with fixed levels. Returns (parts, names)."""
    parts, names = [], []
    for col in CAT_COLS:
        vals = df[col].astype(str)
        for lev in cat_levels[col]:
            parts.append((vals == lev).astype(np.float32).to_numpy()[:, None])
            names.append(f"{col}={lev}")
    return parts, names


def _numeric_matrix(df, num_cols):
    num_df = pd.DataFrame(index=df.index)
    for col in num_cols:
        if col == "ContextWindow":
            num_df[col] = parse_context_window(df[col])
        else:
            num_df[col] = pd.to_numeric(df[col], errors="coerce")
    return num_df


def build_feature_frame(df, num_cols):
    """Fit preprocessing on ``df``. Returns (X, feature_names, state)."""
    from sklearn.preprocessing import StandardScaler

    cat_levels = {
        col: sorted(df[col].dropna().astype(str).unique().tolist())
        for col in CAT_COLS
    }
    num_df = _numeric_matrix(df, num_cols)
    medians = num_df.median()
    scaler = StandardScaler().fit(num_df.fillna(medians))

    state = {
        "cat_levels": cat_levels,
        "num_cols": list(num_cols),
        "num_medians": medians.to_dict(),
        "num_mean": scaler.mean_.tolist(),
        "num_scale": scaler.scale_.tolist(),
    }
    X, feature_names = transform_with_state(df, num_cols, state)
    return X, feature_names, state


def transform_with_state(df, num_cols, state):
    """Featurize ``df`` using a fitted state (inference / held-out splits)."""
    X_parts, feature_names = _encode_categoricals(df, state["cat_levels"])

    num_df = _numeric_matrix(df, num_cols).fillna(
        pd.Series(state["num_medians"])
    )
    num_arr = (
        (num_df.to_numpy(dtype=np.float64) - np.array(state["num_mean"]))
        / np.array(state["num_scale"])
    ).astype(np.float32)
    for i, col in enumerate(num_cols):
        X_parts.append(num_arr[:, i][:, None])
        feature_names.append(col)

    return np.hstack(X_parts), feature_names


def targets_to_array(df, target_cols):
    return df[target_cols].apply(pd.to_numeric, errors="coerce").to_numpy(dtype=np.float64)


def save_preprocessor(path, num_cols, state, y_mean, y_scale, feature_names, target_cols):
    joblib.dump(
        {
            "num_cols": num_cols,
            "cat_levels": state["cat_levels"],
            "num_medians": state["num_medians"],
            "num_mean": state["num_mean"],
            "num_scale": state["num_scale"],
            "feature_names": feature_names,
            "target_cols": target_cols,
            "y_mean": y_mean,
            "y_scale": y_scale,
        },
        path,
    )
