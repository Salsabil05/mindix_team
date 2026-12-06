"""Loads trained models (.keras or .joblib) + preprocessors and serves predictions.

Supported model artifacts in ``backend/models/``:

* ``<name>_model.keras``  — a Keras model. It receives the preprocessed feature
  matrix and must output the targets in *standardized* units; they are
  un-scaled with ``y_scale`` / ``y_mean`` from the preprocessor.

* ``<name>_model.joblib`` — any scikit-learn-compatible estimator (or a dict
  ``{"model": estimator, "output_scaled": bool}``). ``predict(X)`` is called on
  the same preprocessed matrix. If ``output_scaled`` is true (or the file is a
  plain estimator and ``predictor`` config says so), outputs are un-scaled;
  otherwise they are returned as-is (assumed original units, ordered as
  ``target_cols`` in the preprocessor).

Missing artifacts are skipped so the app still runs; prediction endpoints
return a clear error until the user drops their own model files in place.
"""
import os
import sys

import joblib
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODELS_DIR = os.path.join(ROOT, "backend", "models")
PREP_DIR = os.path.join(ROOT, "backend", "preprocessors")

MODEL_NAMES = ["performance", "energy", "water"]
MODELS = {}


def _load_joblib_model(path):
    obj = joblib.load(path)
    if isinstance(obj, dict) and "model" in obj:
        return obj["model"], bool(obj.get("output_scaled", False))
    # plain estimator: outputs are assumed to be in ORIGINAL units already
    return obj, False


def load_all():
    keras = None
    for name in MODEL_NAMES:
        prep_path = os.path.join(PREP_DIR, f"{name}_preprocessor.joblib")
        if not os.path.exists(prep_path):
            print(f"[predictor] {name}: preprocessor missing — skipped")
            continue

        keras_path = os.path.join(MODELS_DIR, f"{name}_model.keras")
        joblib_path = os.path.join(MODELS_DIR, f"{name}_model.joblib")
        prep = joblib.load(prep_path)

        if os.path.exists(keras_path):
            if keras is None:
                import tensorflow as tf  # noqa: F401
                from tensorflow import keras as _keras
                keras = _keras
            model = keras.models.load_model(keras_path)
            MODELS[name] = {"model": model, "kind": "keras", "prep": prep}
            print(f"[predictor] {name}: loaded .keras model")
        elif os.path.exists(joblib_path):
            model, output_scaled = _load_joblib_model(joblib_path)
            MODELS[name] = {
                "model": model,
                "kind": "joblib",
                "output_scaled": output_scaled,
                "prep": prep,
            }
            print(f"[predictor] {name}: loaded .joblib model (output_scaled={output_scaled})")
        else:
            print(f"[predictor] {name}: no model file — skipped")


def _entry(name: str):
    if name not in MODELS:
        raise RuntimeError(
            f"Model '{name}' is not available — drop {name}_model.keras or "
            f"{name}_model.joblib into backend/models/"
        )
    return MODELS[name]


def _raw_predict(entry: dict, X: np.ndarray) -> np.ndarray:
    model = entry["model"]
    if entry["kind"] == "keras":
        return model.predict(X, verbose=0)
    # sklearn-style estimator
    return np.asarray(model.predict(X), dtype=np.float64)


def _to_original(entry: dict, y: np.ndarray) -> np.ndarray:
    """Convert raw model outputs to original units."""
    prep = entry["prep"]
    y = np.asarray(y, dtype=np.float64)
    if y.ndim == 1:
        y = y.reshape(1, -1)
    needs_unscale = entry["kind"] == "keras" or entry.get("output_scaled", False)
    if needs_unscale:
        return y * np.array(prep["y_scale"]) + np.array(prep["y_mean"])
    return y


def _row_to_df(payload: dict, prep: dict) -> pd.DataFrame:
    """Ensure every expected column exists (missing -> NaN -> median fill)."""
    needed = list(common.CAT_COLS) + list(prep["num_cols"])
    row = {c: payload.get(c) for c in needed}
    return pd.DataFrame([row])


def _frame(payloads, prep):
    if isinstance(payloads, dict):
        df = _row_to_df(payloads, prep)
    else:
        df = pd.DataFrame(payloads)
        needed = list(common.CAT_COLS) + list(prep["num_cols"])
        for c in needed:
            if c not in df.columns:
                df[c] = np.nan
    X, _ = common.transform_with_state(df, prep["num_cols"], prep)
    return X


def predict(name: str, payload: dict) -> dict:
    """Run one model on a single configuration dict.

    Returns {target_column: float} in original units.
    """
    entry = _entry(name)
    prep = entry["prep"]
    X = _frame(payload, prep)
    y = _to_original(entry, _raw_predict(entry, X))[0]
    return {col: float(val) for col, val in zip(prep["target_cols"], y)}


def predict_batch(name: str, payloads: list) -> np.ndarray:
    """Run one model on many configs. Returns (n, n_targets) original units."""
    entry = _entry(name)
    prep = entry["prep"]
    X = _frame(payloads, prep)
    return _to_original(entry, _raw_predict(entry, X))


def target_meta(name: str):
    return common.TARGET_META[name]
