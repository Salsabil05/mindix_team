# AI Performance & Energy Intelligence Platform

A SaaS that predicts AI model **performance (latency)** and **energy consumption** using the project's own scikit-learn models, plus an intelligent recommendation engine that ranks alternative configurations.

## Stack

- **Frontend** : React 19 + Vite + Tailwind CSS 4 + Recharts + Lucide + Axios + React Router
- **Backend** : FastAPI + SQLite
- **ML** : the user's own scikit-learn models (`.joblib`) in `data/` + the master dataset

## Scope

Performance (latency) + energy (Wh/request) + recommendations. The three user-trained
models are wired in directly — there is no separate model-training pipeline.

## Models

All artifacts live in `data/` and are loaded lazily by `backend/ml/user_models.py`:

| File | What it is | Predicts |
|---|---|---|
| `best_model.joblib` | `TransformedTargetRegressor` (29 features) | latency in **seconds** |
| `extra_trees.joblib` | `ExtraTreesRegressor` (24 features) | energy in **Wh/request** |
| `recommendation_system.joblib` | bundle: both models + feature lists + policy | — (policy: min energy s.t. latency ≤ limit) |
| `master_environmental_dataset.csv` | ~60k rows, 109 cols | source for options, benchmark lookup, candidate pool |

### Feature engineering (`backend/ml/user_models.py`)

- **Energy model** — 24 features: `ContextWindow` parsed to tokens,
  `length` mapped to an order (Short/Medium/Long/Extra Long), raw numerics
  (`Query Length`, power draws, GPU utils, `PUE`), one-hot `Size`/`Hardware`/`Host`.
- **Performance model** — 29 features: the above plus `Company` (looked up per
  `Model` from the dataset), `ctx_k`, `is_reasoning` (regex on the model name),
  and 16 benchmark scores (GPQA Diamond, AIME 2025, LiveCodeBench, …) taken as
  the per-model median from the master dataset.
- **Recommendations** — every unique configuration in the dataset is scored by
  both models once (cached). Priorities: `lowest_energy` (min energy subject to
  the bundle's `latency_limit_s`), `best_performance` (min latency), `balanced`
  (0.5/0.5 min-max normalized energy + latency).

## Running locally

```bash
# Backend (project root)
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt          # Windows
.venv/Scripts/python -m uvicorn backend.main:app --port 8000

# Frontend
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api -> :8000; use :5174 if busy)
```

Python env used during development: Python 3.10, scikit-learn 1.7.x,
numpy 2.x, pandas 2.x, joblib, FastAPI, python-jose, passlib-free PBKDF2 auth.

## API

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/register` · `/api/auth/login` | Auth (JWT) |
| POST | `/api/auth/forgot-password` · `/reset-password` | Password reset (dev code in response) |
| GET | `/api/auth/me` | Current user + analyses count |
| GET | `/api/options` | Form options: 82 models, categories, numeric ranges |
| POST | `/api/predict/performance` | `{inputs}` → `predicted_latency_s`, `is_reasoning` |
| POST | `/api/predict/energy` | `{inputs}` → `predicted_energy_wh` |
| POST | `/api/recommend` | `{config, priority}` → ranked alternatives + your rank |
| GET/DELETE | `/api/analyses[/{id}]` | History |

Form `inputs` fields: `Model`, `Size`, `Hardware`, `Host`, `ContextWindow`,
`length`, `Query Length`, `GPUs Power Draw`, `Non-GPUs Power Draw`,
`Max GPU Power Utilization`, `Min GPU Power Utilization`,
`Non-GPU Power Utilization`, `PUE`.

Interactive API docs: http://localhost:8000/docs

## License

Apache License 2.0 — see [LICENSE](LICENSE).
