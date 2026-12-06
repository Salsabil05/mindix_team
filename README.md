# Water Intelligence — AI Water Consumption Analysis Platform

A water-focused SaaS that predicts AI model **water consumption** with a trained ML model and provides intelligent, data-driven recommendations for lower-water configurations.

## Stack

- **Frontend** : React 19 + Vite + Tailwind CSS 4 + Recharts + Lucide + Axios + React Router
- **Backend** : FastAPI + SQLite
- **ML** : scikit-learn / Keras models loaded from `backend/models/` (`.joblib` or `.keras`) + joblib preprocessors

## Scope

Water analysis **only**. No performance, energy or carbon features anywhere in the UI or API surface used by the frontend.

## Running locally

```bash
# Backend (project root)
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt          # Windows
.venv/Scripts/python -m uvicorn backend.main:app --port 8000

# Frontend
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api -> :8000)
```

## Adding your own model

Drop your trained model into `backend/models/`:

- `water_model.joblib` — a scikit-learn-compatible estimator, or a dict
  `{"model": estimator, "output_scaled": bool}`.
  - `output_scaled=False` (default): `predict(X)` must return the 15 water
    targets **in original units**, ordered as `target_cols` in
    `backend/preprocessors/water_preprocessor.joblib`.
  - `output_scaled=True`: outputs are standardized and un-scaled with the
    preprocessor's `y_mean` / `y_scale`.
- `water_model.keras` — a Keras model receiving the same preprocessed matrix,
  outputting standardized targets (un-scaled automatically).

`X` is produced by `backend/ml/common.py` (`transform_with_state`) from the
form inputs: one-hot `Size, Hardware, Host, length, Model` + scaled numeric
features (`ContextWindow` parsed to tokens, `Query Length`, power draws, GPU
utils, `PUE`, `WUE (Site)`, `WUE (Source)`). Missing values are median-filled.

Restart the backend after adding the file. The app runs without models
(prediction endpoints return a clear error until one is present).

## Recommendation engine

`backend/ml/recommend.py` enumerates every unique configuration in the
dataset, runs the water model on each, and ranks them:

- `lowest_water` — lowest mean combined water per response
- `most_consistent` — lowest water-consumption variability (std)

Explanations are computed from real predicted values vs. the user's config
(e.g. "+/-x% water per response", "≈ y L saved per response").

## API

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/register` · `/api/auth/login` | Auth (JWT) |
| POST | `/api/auth/forgot-password` · `/reset-password` | Password reset (dev code in response) |
| GET | `/api/auth/me` | Current user + analyses count |
| GET | `/api/options` | Form options: categories, numeric ranges, water targets |
| POST | `/api/predict/water` | Water prediction `{inputs, outputs[]}` |
| POST | `/api/recommend` | `{config, priority}` → ranked water alternatives |
| GET/DELETE | `/api/analyses[/{id}]` | History |
