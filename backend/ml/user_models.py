"""Adapter for the user's own scikit-learn models.

Artifacts (in ``data/``):
  * ``best_model.joblib``            — performance model (TransformedTargetRegressor)
                                       predicts total latency in seconds.
  * ``extra_trees.joblib``           — energy model (ExtraTreesRegressor)
                                       predicts energy per request in Wh.
  * ``recommendation_system.joblib`` — bundle dict with both models, feature
                                       lists and the ranking policy.
  * ``master_environmental_dataset.csv`` — source dataset used for option
                                       values, benchmark lookup and the
                                       recommendation candidate pool.

Feature engineering replicates the training pipelines:
  * energy : 24 features (ContextWindow_tokens, length_order, raw numerics,
              one-hot Size / Hardware / Host)
  * perf   : 29 features (13 base incl. Company, ctx_k, is_reasoning +
              16 benchmark scores looked up per Model from the dataset)
"""
import os
import re
import sys

import joblib
import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA_DIR = os.path.join(ROOT, "data")

_perf_model = None
_energy_model = None
_bundle = None
_df = None
_model_info = None

PERF_MODEL_PATH = os.path.join(DATA_DIR, "best_model.joblib")
ENERGY_MODEL_PATH = os.path.join(DATA_DIR, "extra_trees.joblib")
BUNDLE_PATH = os.path.join(DATA_DIR, "recommendation_system.joblib")
MASTER_CSV = os.path.join(DATA_DIR, "master_environmental_dataset.csv")

# length_order per project doc (energy pipeline): Short=1 … Extra Long=4
LENGTH_ORDER = {"Short": 1, "Medium": 2, "Long": 3, "Extra Long": 4}
REASONING_RE = re.compile(r"reason|o1|o3|r1|thinking|qwq|deepseek-r1", re.I)

ENERGY_NUM = [
    "Query Length", "GPUs Power Draw", "Non-GPUs Power Draw",
    "Max GPU Power Utilization", "Min GPU Power Utilization",
    "Non-GPU Power Utilization", "PUE",
]
PERF_BASE = [
    "Company", "Size", "Hardware", "Host", "length", "Query Length",
    "ctx_k", "is_reasoning", "GPUs Power Draw", "Non-GPUs Power Draw",
    "Max GPU Power Utilization", "Min GPU Power Utilization",
    "Non-GPU Power Utilization",
]
CTX_RE = re.compile(r"^([\d.]+)\s*([km]?)$", re.I)


def _parse_ctx_tokens(v):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return np.nan
    m = CTX_RE.match(str(v).strip().lower())
    if not m:
        return np.nan
    mult = {"": 1.0, "k": 1e3, "m": 1e6}[m.group(2)]
    return float(m.group(1)) * mult


def load_all():
    global _perf_model, _energy_model, _bundle, _df, _model_info
    if _perf_model is not None:
        return
    _perf_model = joblib.load(PERF_MODEL_PATH)
    _energy_model = joblib.load(ENERGY_MODEL_PATH)
    _bundle = joblib.load(BUNDLE_PATH)
    _df = pd.read_csv(MASTER_CSV, low_memory=False)
    # per-model benchmark profile (median across snapshot rows) + company
    bench_cols = [c for c in _perf_model.feature_names_in_
                  if c not in PERF_BASE]
    for c in bench_cols:
        # benchmark cells mix formats: "85%", "1,234", plain numbers
        _df[c] = pd.to_numeric(
            _df[c].astype(str).str.replace(",", "", regex=False)
                      .str.replace("%", "", regex=False),
            errors="coerce")
    agg = {c: "median" for c in bench_cols}
    agg["Company"] = "first"
    _model_info = _df.groupby("Model").agg(agg)
    print(f"[user_models] loaded: perf={type(_perf_model).__name__}, "
          f"energy={type(_energy_model).__name__}, models={_model_info.shape[0]}")


def options():
    """Dropdown values + numeric ranges for the frontend forms."""
    load_all()
    def rng(col):
        s = pd.to_numeric(_df[col], errors="coerce").dropna()
        return {"min": float(s.min()), "max": float(s.max()),
                "median": float(s.median())}
    return {
        "models": sorted(_df["Model"].dropna().astype(str).unique().tolist()),
        "categorical": {
            "Size": sorted(_df["Size"].dropna().astype(str).unique().tolist()),
            "Hardware": sorted(_df["Hardware"].dropna().astype(str).unique().tolist()),
            "Host": sorted(_df["Host"].dropna().astype(str).unique().tolist()),
            "length": sorted(_df["length"].dropna().astype(str).unique().tolist()),
            "ContextWindow": sorted(_df["ContextWindow"].dropna().astype(str).unique().tolist()),
        },
        "numeric": {c: rng(c) for c in ENERGY_NUM},
    }


def _base_record(payload: dict) -> dict:
    """Normalise a form payload into the raw config fields."""
    return {
        "Model": payload.get("Model"),
        "Size": payload.get("Size"),
        "Hardware": payload.get("Hardware"),
        "Host": payload.get("Host"),
        "ContextWindow": payload.get("ContextWindow"),
        "length": payload.get("length"),
        "Query Length": payload.get("Query Length"),
        **{c: payload.get(c) for c in ENERGY_NUM},
    }


def _energy_frame(records: list) -> pd.DataFrame:
    feats = list(_energy_model.feature_names_in_)
    rows = []
    for r in records:
        ctx = _parse_ctx_tokens(r.get("ContextWindow"))
        row = {
            "ContextWindow_tokens": ctx,
            "length_order": LENGTH_ORDER.get(r.get("length"), np.nan),
        }
        for c in ENERGY_NUM:
            row[c] = pd.to_numeric(r.get(c), errors="coerce")
        for c in ["Size", "Hardware", "Host"]:
            for lev in _df[c].dropna().astype(str).unique():
                row[f"{c}_{lev}"] = 1.0 if str(r.get(c)) == lev else 0.0
        rows.append({f: row.get(f, 0.0) for f in feats})
    return pd.DataFrame(rows)


def _perf_frame(records: list) -> pd.DataFrame:
    feats = list(_perf_model.feature_names_in_)
    bench_cols = [f for f in feats if f not in PERF_BASE]
    rows = []
    for r in records:
        model = str(r.get("Model"))
        info = _model_info.loc[model] if model in _model_info.index else None
        ctx = _parse_ctx_tokens(r.get("ContextWindow"))
        row = {
            "Company": (info["Company"] if info is not None else r.get("Company")),
            "Size": r.get("Size"),
            "Hardware": r.get("Hardware"),
            "Host": r.get("Host"),
            "length": r.get("length"),
            "Query Length": pd.to_numeric(r.get("Query Length"), errors="coerce"),
            "ctx_k": (ctx / 1000.0) if pd.notna(ctx) else np.nan,
            "is_reasoning": 1 if REASONING_RE.search(model) else 0,
        }
        for c in ENERGY_NUM:
            row[c] = pd.to_numeric(r.get(c), errors="coerce")
        for b in bench_cols:
            row[b] = (info[b] if info is not None else np.nan)
        rows.append({f: row.get(f) for f in feats})
    return pd.DataFrame(rows)


def predict_performance(payload: dict) -> dict:
    load_all()
    rec = _base_record(payload)
    X = _perf_frame([rec])
    latency = float(_perf_model.predict(X[list(_perf_model.feature_names_in_)])[0])
    return {
        "predicted_latency_s": round(latency, 3),
        "model": rec["Model"],
        "is_reasoning": bool(REASONING_RE.search(str(rec["Model"]))),
    }


def predict_energy(payload: dict) -> dict:
    load_all()
    rec = _base_record(payload)
    X = _energy_frame([rec])
    wh = float(_energy_model.predict(X[list(_energy_model.feature_names_in_)])[0])
    return {
        "predicted_energy_wh": round(wh, 4),
        "model": rec["Model"],
    }


# ---------------------------------------------------------------------------
# Recommendation — replicates the bundle's policy:
#   minimize predicted energy subject to predicted latency <= latency_limit
# ---------------------------------------------------------------------------

CANDIDATES = None


def _candidate_configs():
    """Unique raw configurations from the master dataset."""
    cols = ["Model", "Size", "Hardware", "Host", "ContextWindow", "length",
            "Query Length"] + ENERGY_NUM
    df = _df[cols].drop_duplicates().reset_index(drop=True)
    return df.to_dict("records")


def build_candidates():
    global CANDIDATES
    load_all()
    cfgs = _candidate_configs()
    # batch in chunks to bound memory
    perf_preds, energy_preds = [], []
    for i in range(0, len(cfgs), 2000):
        chunk = cfgs[i:i + 2000]
        perf_preds.extend(_perf_model.predict(_perf_frame(chunk)))
        energy_preds.extend(_energy_model.predict(_energy_frame(chunk)))
    out = pd.DataFrame(cfgs)
    out["predicted_latency_s"] = perf_preds
    out["predicted_energy_wh"] = energy_preds
    CANDIDATES = out
    return CANDIDATES


def _policy():
    return _bundle.get("policy", {}) if _bundle else {}


def recommend(payload: dict, priority: str = "lowest_energy", top_k: int = 5) -> dict:
    """Rank configurations. Priorities: lowest_energy | best_performance | balanced."""
    load_all()
    if priority not in {"lowest_energy", "best_performance", "balanced"}:
        raise ValueError("priority must be lowest_energy | best_performance | balanced")
    if CANDIDATES is None:
        build_candidates()

    pol = _policy()
    latency_limit = pol.get("latency_limit_s")

    user = _base_record(payload)
    u_perf = float(_perf_model.predict(_perf_frame([user]))[0])
    u_energy = float(_energy_model.predict(_energy_frame([user]))[0])

    df = CANDIDATES.copy()
    # apply the bundle's latency constraint for energy-focused priorities
    if priority == "lowest_energy" and latency_limit:
        df = df[df["predicted_latency_s"] <= latency_limit].copy()
    if priority == "best_performance":
        df = df.sort_values("predicted_latency_s")
        score_col = "predicted_latency_s"
        ascending = True
    elif priority == "lowest_energy":
        df = df.sort_values("predicted_energy_wh")
        score_col = "predicted_energy_wh"
        ascending = True
    else:  # balanced — policy weights 0.5/0.5 on min-max normalised scores
        e = df["predicted_energy_wh"]
        l = df["predicted_latency_s"]
        e_n = (e - e.min()) / (e.max() - e.min() + 1e-9)
        l_n = (l - l.min()) / (l.max() - l.min() + 1e-9)
        df["_score"] = 0.5 * e_n + 0.5 * l_n
        df = df.sort_values("_score")
        score_col, ascending = "_score", True

    df = df.head(top_k * 3)  # shortlist then rebuild full list below

    results = []
    for rank, (_, r) in enumerate(df.head(top_k).iterrows(), start=1):
        cfg = {c: (None if pd.isna(r[c]) else r[c]) for c in
               ["Model", "Size", "Hardware", "Host", "ContextWindow", "length",
                "Query Length"] + ENERGY_NUM}
        d_energy = _pct(r["predicted_energy_wh"], u_energy)
        d_lat = _pct(r["predicted_latency_s"], u_perf)
        expl = []
        if d_energy is not None:
            expl.append(f"{abs(d_energy):.0f}% {'less' if d_energy < 0 else 'more'} energy "
                        f"({r['predicted_energy_wh']:.2f} vs {u_energy:.2f} Wh)")
        if d_lat is not None:
            expl.append(f"{abs(d_lat):.0f}% {'lower' if d_lat < 0 else 'higher'} latency "
                        f"({r['predicted_latency_s']:.1f}s vs {u_perf:.1f}s)")
        results.append({
            "rank": rank,
            "config": cfg,
            "predicted_latency_s": round(float(r["predicted_latency_s"]), 3),
            "predicted_energy_wh": round(float(r["predicted_energy_wh"]), 4),
            "vs_user": {"energy_pct": d_energy, "latency_pct": d_lat},
            "explanation": "; ".join(expl) if expl else "Comparable prediction.",
        })

    # user rank = position the user's own prediction would take among ALL
    # dataset candidates (1 + number strictly better on the priority metric).
    # The SLA-filtered pool is only used to build the recommendation list;
    # the rank is global so a config exceeding the latency limit is still
    # honestly positioned (and flagged via user_within_latency_limit).
    pool = CANDIDATES
    if priority == "best_performance":
        user_rank = int((pool["predicted_latency_s"] < u_perf).sum()) + 1
    elif priority == "lowest_energy":
        user_rank = int((pool["predicted_energy_wh"] < u_energy).sum()) + 1
    else:
        e = pool["predicted_energy_wh"]; l = pool["predicted_latency_s"]
        e_min, e_max = e.min(), e.max()
        l_min, l_max = l.min(), l.max()
        scores = 0.5 * (e - e_min) / (e_max - e_min + 1e-9) \
               + 0.5 * (l - l_min) / (l_max - l_min + 1e-9)
        u_e_n = (u_energy - e_min) / (e_max - e_min + 1e-9)
        u_l_n = (u_perf - l_min) / (l_max - l_min + 1e-9)
        u_score = 0.5 * u_e_n + 0.5 * u_l_n
        user_rank = int((scores < u_score).sum()) + 1
    total = int(len(pool))
    user_within_limit = (latency_limit is None) or (u_perf <= latency_limit)

    return {
        "priority": priority,
        "user_prediction": {
            "latency_s": round(u_perf, 3),
            "energy_wh": round(u_energy, 4),
        },
        "latency_limit_s": latency_limit,
        "user_within_latency_limit": user_within_limit,
        "total_candidates": total,
        "user_rank": user_rank,
        "recommendations": results,
    }


def _pct(new, old):
    if old in (None, 0):
        return None
    return round((new - old) / abs(old) * 100, 1)
