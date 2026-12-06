"""Train the three Keras models (performance, energy, water).

Saves, for each model:
  backend/models/<name>_model.keras
  backend/preprocessors/<name>_preprocessor.joblib
Metrics (MAE / RMSE / R^2 per output, original units) -> backend/models/metrics.json
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common  # noqa: E402

MODELS_DIR = "backend/models"
PREP_DIR = "backend/preprocessors"
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(PREP_DIR, exist_ok=True)

RANDOM_STATE = 42


def build_model(n_inputs, n_outputs):
    import tensorflow as tf
    from tensorflow import keras

    model = keras.Sequential(
        [
            keras.layers.Input(shape=(n_inputs,)),
            keras.layers.Dense(256, activation="relu"),
            keras.layers.Dropout(0.2),
            keras.layers.Dense(128, activation="relu"),
            keras.layers.Dropout(0.1),
            keras.layers.Dense(64, activation="relu"),
            keras.layers.Dense(n_outputs),
        ]
    )
    model.compile(
        optimizer=keras.optimizers.Adam(learning_rate=1e-3),
        loss="mse",
        metrics=["mae"],
    )
    return model


def evaluate(y_true, y_pred, target_cols):
    from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

    metrics = {}
    for i, col in enumerate(target_cols):
        yt, yp = y_true[:, i], y_pred[:, i]
        mask = ~np.isnan(yt)
        yt, yp = yt[mask], yp[mask]
        rmse = float(np.sqrt(mean_squared_error(yt, yp)))
        metrics[col] = {
            "mae": float(mean_absolute_error(yt, yp)),
            "rmse": rmse,
            "r2": float(r2_score(yt, yp)),
        }
    return metrics


def train_one(name, df, num_cols, target_cols, epochs=80):
    import tensorflow as tf
    from sklearn.model_selection import train_test_split
    from sklearn.preprocessing import StandardScaler

    print(f"\n{'='*70}\nTraining {name}: {df.shape[0]} rows, {len(target_cols)} targets")

    # drop rows with missing targets
    Y = common.targets_to_array(df, target_cols)
    valid = ~np.isnan(Y).any(axis=1)
    df = df.loc[valid].reset_index(drop=True)
    Y = Y[valid]
    print(f"rows after dropping NaN targets: {len(df)}")

    # split BEFORE featurization (fit scalers on train only -> no leakage)
    idx = np.arange(len(df))
    tr, tmp = train_test_split(idx, test_size=0.30, random_state=RANDOM_STATE)
    va, te = train_test_split(tmp, test_size=0.50, random_state=RANDOM_STATE)

    df_tr = df.iloc[tr].reset_index(drop=True)
    df_va = df.iloc[va].reset_index(drop=True)
    df_te = df.iloc[te].reset_index(drop=True)

    X_tr, feature_names, state = common.build_feature_frame(df_tr, num_cols)
    X_va, _ = common.transform_with_state(df_va, num_cols, state)
    X_te, _ = common.transform_with_state(df_te, num_cols, state)

    Y_tr, Y_va, Y_te = Y[tr], Y[va], Y[te]

    # scale targets
    y_scaler = StandardScaler().fit(Y_tr)
    Ytr_s = y_scaler.transform(Y_tr).astype(np.float32)
    Yva_s = y_scaler.transform(Y_va).astype(np.float32)

    model = build_model(X_tr.shape[1], Y_tr.shape[1])
    model.summary(print_fn=lambda *a: print("  " + " ".join(str(x) for x in a)))

    import tensorflow as tf

    callbacks = [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss", patience=10, restore_best_weights=True
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss", factor=0.5, patience=5, min_lr=1e-5
        ),
    ]
    history = model.fit(
        X_tr, Ytr_s,
        validation_data=(X_va, Yva_s),
        epochs=epochs,
        batch_size=512,
        callbacks=callbacks,
        verbose=1,
    )

    # evaluate on test in ORIGINAL units
    pred_s = model.predict(X_te, verbose=0)
    pred = y_scaler.inverse_transform(pred_s)
    metrics = evaluate(Y_te, pred, target_cols)

    # aggregate R2 (mean over outputs)
    r2s = [m["r2"] for m in metrics.values()]
    print(f"\n{name} test metrics — mean R2: {np.mean(r2s):.4f}, "
          f"epochs run: {len(history.history['loss'])}")
    for col, m in metrics.items():
        print(f"  {col:55s} MAE={m['mae']:12.4f}  RMSE={m['rmse']:12.4f}  R2={m['r2']:.4f}")

    # save artifacts
    model_path = f"{MODELS_DIR}/{name}_model.keras"
    prep_path = f"{PREP_DIR}/{name}_preprocessor.joblib"
    model.save(model_path)
    common.save_preprocessor(
        prep_path, num_cols, state,
        y_mean=y_scaler.mean_.tolist(), y_scale=y_scaler.scale_.tolist(),
        feature_names=feature_names, target_cols=target_cols,
    )
    print(f"saved {model_path} and {prep_path}")
    return {"model": name, "mean_r2": float(np.mean(r2s)), "metrics": metrics,
            "epochs": len(history.history["loss"]),
            "n_train": int(len(tr)), "n_test": int(len(te))}


def main():
    perf, env = common.load_datasets()
    results = {}

    results["performance"] = train_one(
        "performance", perf, common.PERF_NUM_COLS, common.PERF_TARGETS
    )
    results["energy"] = train_one(
        "energy", env, common.ENERGY_NUM_COLS, common.ENERGY_TARGETS
    )
    results["water"] = train_one(
        "water", env, common.WATER_NUM_COLS, common.WATER_TARGETS
    )

    with open(f"{MODELS_DIR}/metrics.json", "w") as f:
        json.dump(results, f, indent=2)
    print("\nAll models trained. Metrics ->", f"{MODELS_DIR}/metrics.json")


if __name__ == "__main__":
    main()
